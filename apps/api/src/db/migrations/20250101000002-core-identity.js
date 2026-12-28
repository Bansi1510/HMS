'use strict';
const { enableTenantRls, addUpdatedAtTrigger, makeImmutable } = require('../migrationHelpers');

module.exports = {
  async up(qi) {
    await qi.sequelize.transaction(async (tx) => {
      const q = (s) => qi.sequelize.query(s, { transaction: tx });

      // app_user_id(): current authenticated user, set per transaction (needed before an org is chosen).
      await q(`CREATE OR REPLACE FUNCTION app_user_id() RETURNS uuid LANGUAGE sql STABLE AS
        $$ SELECT NULLIF(current_setting('app.user_id', true), '')::uuid $$`);

      // Global identity: one row per mobile number across all organizations.
      await q(`CREATE TABLE users (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        mobile varchar(20) NOT NULL,
        name varchar(150),
        email varchar(255),
        status varchar(20) NOT NULL DEFAULT 'active' CHECK (status IN ('active','blocked')),
        authz_version integer NOT NULL DEFAULT 1,
        last_login_at timestamptz,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        deleted_at timestamptz
      )`);
      await q(`CREATE UNIQUE INDEX users_mobile_uq ON users (mobile) WHERE deleted_at IS NULL`);

      await q(`CREATE TABLE organizations (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        name varchar(200) NOT NULL,
        slug varchar(80) NOT NULL,
        status varchar(20) NOT NULL DEFAULT 'pending'
          CHECK (status IN ('pending','active','suspended','closed')),
        owner_user_id uuid REFERENCES users(id),
        timezone varchar(60) NOT NULL DEFAULT 'Asia/Kolkata',
        currency char(3) NOT NULL DEFAULT 'INR',
        settings jsonb NOT NULL DEFAULT '{}'::jsonb,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        deleted_at timestamptz
      )`);
      await q(`CREATE UNIQUE INDEX organizations_slug_uq ON organizations (slug) WHERE deleted_at IS NULL`);

      await q(`CREATE TABLE organization_members (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        organization_id uuid NOT NULL REFERENCES organizations(id),
        user_id uuid NOT NULL REFERENCES users(id),
        member_type varchar(20) NOT NULL CHECK (member_type IN ('owner','staff','student','guardian')),
        status varchar(20) NOT NULL DEFAULT 'active' CHECK (status IN ('active','suspended','removed')),
        joined_at timestamptz NOT NULL DEFAULT now(),
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        UNIQUE (organization_id, id),
        UNIQUE (organization_id, user_id)
      )`);
      await q(`CREATE INDEX organization_members_user_idx ON organization_members (user_id)`);

      await q(`CREATE TABLE audit_logs (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        organization_id uuid NOT NULL REFERENCES organizations(id),
        actor_user_id uuid REFERENCES users(id),
        action varchar(100) NOT NULL,
        entity varchar(80),
        entity_id varchar(64),
        diff jsonb,
        ip varchar(64),
        request_id varchar(64),
        created_at timestamptz NOT NULL DEFAULT now()
      )`);
      await q(`CREATE INDEX audit_logs_org_created_idx ON audit_logs (organization_id, created_at DESC)`);
      await q(`CREATE INDEX audit_logs_entity_idx ON audit_logs (organization_id, entity, entity_id)`);

      for (const t of ['users', 'organizations', 'organization_members']) await addUpdatedAtTrigger(qi, t, tx);
      await makeImmutable(qi, 'audit_logs', tx);

      // ---- RLS ----
      // organizations: visible/modifiable only for the active org, or (read) orgs the user belongs to.
      await q('ALTER TABLE organizations ENABLE ROW LEVEL SECURITY');
      await q('ALTER TABLE organizations FORCE ROW LEVEL SECURITY');
      await q(`CREATE POLICY org_select ON organizations FOR SELECT USING (
        id = app_org_id() OR id IN (SELECT organization_id FROM organization_members WHERE user_id = app_user_id()))`);
      await q(`CREATE POLICY org_write ON organizations FOR ALL USING (id = app_org_id()) WITH CHECK (id = app_org_id())`);

      // organization_members: tenant rows, plus a user may list their own memberships (org switching).
      await q('ALTER TABLE organization_members ENABLE ROW LEVEL SECURITY');
      await q('ALTER TABLE organization_members FORCE ROW LEVEL SECURITY');
      await q(`CREATE POLICY om_select ON organization_members FOR SELECT
        USING (organization_id = app_org_id() OR user_id = app_user_id())`);
      await q(`CREATE POLICY om_write ON organization_members FOR ALL
        USING (organization_id = app_org_id()) WITH CHECK (organization_id = app_org_id())`);

      await enableTenantRls(qi, 'audit_logs', tx);
    });
  },
  async down(qi) {
    for (const t of ['audit_logs', 'organization_members', 'organizations', 'users'])
      await qi.sequelize.query(`DROP TABLE IF EXISTS ${t} CASCADE`);
    await qi.sequelize.query('DROP FUNCTION IF EXISTS app_user_id()');
  },
};
