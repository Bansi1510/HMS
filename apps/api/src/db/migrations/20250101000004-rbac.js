'use strict';
const { enableTenantRls, addUpdatedAtTrigger, makeImmutable } = require('../migrationHelpers');
const ZERO = "'00000000-0000-0000-0000-000000000000'::uuid";

module.exports = {
  async up(qi) {
    await qi.sequelize.transaction(async (tx) => {
      const q = (s) => qi.sequelize.query(s, { transaction: tx });

      // Authorization cache versions: bump => cached permission sets become unreachable.
      await q('ALTER TABLE organizations ADD COLUMN authz_version integer NOT NULL DEFAULT 1');
      await q('ALTER TABLE organization_members ADD COLUMN authz_version integer NOT NULL DEFAULT 1');

      // Catalogue tables: organization_id NULL = platform/system row (visible to all, writable only by owner role).
      const cat = (table, extraCols, uniq) => q(`CREATE TABLE ${table} (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        organization_id uuid REFERENCES organizations(id),
        ${extraCols}
        sort_order integer NOT NULL DEFAULT 0,
        is_active boolean NOT NULL DEFAULT true,
        is_system boolean NOT NULL DEFAULT false,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
      )`).then(() => q(`CREATE UNIQUE INDEX ${table}_uq ON ${table} (COALESCE(organization_id, ${ZERO}), ${uniq})`));

      await cat('permission_groups', `code varchar(60) NOT NULL, name varchar(120) NOT NULL, icon varchar(60), description text,`, 'code');
      await cat('permission_modules', `group_id uuid NOT NULL REFERENCES permission_groups(id),
        code varchar(60) NOT NULL, name varchar(120) NOT NULL, route_path varchar(200), icon varchar(60), description text,`, 'code');
      await cat('permission_rights', `module_id uuid NOT NULL REFERENCES permission_modules(id),
        action varchar(60) NOT NULL, name varchar(120) NOT NULL, is_enforced boolean NOT NULL DEFAULT false,`, 'module_id, action');
      await q('CREATE INDEX permission_modules_group_idx ON permission_modules (group_id)');
      await q('CREATE INDEX permission_rights_module_idx ON permission_rights (module_id)');

      // A tenant row may only hang under a platform row or a row of the same org (no cross-tenant parents).
      await q(`CREATE OR REPLACE FUNCTION rbac_check_parent() RETURNS trigger LANGUAGE plpgsql AS $$
        DECLARE parent_org uuid; BEGIN
          IF TG_TABLE_NAME = 'permission_modules' THEN SELECT organization_id INTO parent_org FROM permission_groups WHERE id = NEW.group_id;
          ELSE SELECT organization_id INTO parent_org FROM permission_modules WHERE id = NEW.module_id; END IF;
          IF parent_org IS NOT NULL AND parent_org IS DISTINCT FROM NEW.organization_id THEN
            RAISE EXCEPTION 'cross-organization parent reference is not allowed'; END IF;
          RETURN NEW; END $$`);
      for (const t of ['permission_modules', 'permission_rights'])
        await q(`CREATE TRIGGER trg_${t}_parent BEFORE INSERT OR UPDATE ON ${t} FOR EACH ROW EXECUTE FUNCTION rbac_check_parent()`);

      await q(`CREATE TABLE roles (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        organization_id uuid NOT NULL REFERENCES organizations(id),
        code varchar(60) NOT NULL, name varchar(120) NOT NULL, description text,
        is_system boolean NOT NULL DEFAULT false,
        is_protected boolean NOT NULL DEFAULT false,
        grants_all boolean NOT NULL DEFAULT false,
        is_active boolean NOT NULL DEFAULT true,
        cloned_from_role_id uuid,
        created_by uuid REFERENCES users(id),
        created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
        UNIQUE (organization_id, id), UNIQUE (organization_id, code)
      )`);
      await q('CREATE UNIQUE INDEX roles_org_name_uq ON roles (organization_id, lower(name))');

      await q(`CREATE TABLE role_permissions (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        organization_id uuid NOT NULL REFERENCES organizations(id),
        role_id uuid NOT NULL, right_id uuid NOT NULL REFERENCES permission_rights(id),
        granted_by uuid REFERENCES users(id), granted_at timestamptz NOT NULL DEFAULT now(),
        FOREIGN KEY (organization_id, role_id) REFERENCES roles (organization_id, id) ON DELETE CASCADE,
        UNIQUE (role_id, right_id)
      )`);
      await q('CREATE INDEX role_permissions_right_idx ON role_permissions (right_id)');

      await q(`CREATE TABLE user_roles (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        organization_id uuid NOT NULL REFERENCES organizations(id),
        membership_id uuid NOT NULL, role_id uuid NOT NULL,
        hostel_id uuid,
        starts_at timestamptz NOT NULL DEFAULT now(), ends_at timestamptz,
        assigned_by uuid REFERENCES users(id), assigned_at timestamptz NOT NULL DEFAULT now(),
        revoked_at timestamptz, revoked_by uuid REFERENCES users(id),
        FOREIGN KEY (organization_id, membership_id) REFERENCES organization_members (organization_id, id),
        FOREIGN KEY (organization_id, role_id) REFERENCES roles (organization_id, id),
        CHECK (ends_at IS NULL OR ends_at > starts_at)
      )`);
      await q(`CREATE UNIQUE INDEX user_roles_active_uq ON user_roles (membership_id, role_id, COALESCE(hostel_id, ${ZERO})) WHERE revoked_at IS NULL`);
      await q('CREATE INDEX user_roles_member_idx ON user_roles (organization_id, membership_id) WHERE revoked_at IS NULL');

      await q(`CREATE TABLE rbac_audit_logs (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        organization_id uuid NOT NULL REFERENCES organizations(id),
        actor_user_id uuid REFERENCES users(id),
        action varchar(60) NOT NULL, entity varchar(40) NOT NULL, entity_id uuid,
        before jsonb, after jsonb, created_at timestamptz NOT NULL DEFAULT now()
      )`);
      await q('CREATE INDEX rbac_audit_org_idx ON rbac_audit_logs (organization_id, created_at DESC)');

      for (const t of ['permission_groups', 'permission_modules', 'permission_rights', 'roles']) await addUpdatedAtTrigger(qi, t, tx);
      await makeImmutable(qi, 'rbac_audit_logs', tx);

      // RLS: catalogue readable for platform rows + own rows; writes only for own rows.
      for (const t of ['permission_groups', 'permission_modules', 'permission_rights']) {
        await q(`ALTER TABLE ${t} ENABLE ROW LEVEL SECURITY`); await q(`ALTER TABLE ${t} FORCE ROW LEVEL SECURITY`);
        await q(`CREATE POLICY ${t}_sel ON ${t} FOR SELECT USING (organization_id IS NULL OR organization_id = app_org_id())`);
        await q(`CREATE POLICY ${t}_wr ON ${t} FOR ALL USING (organization_id = app_org_id()) WITH CHECK (organization_id = app_org_id())`);
      }
      for (const t of ['roles', 'role_permissions', 'user_roles', 'rbac_audit_logs']) await enableTenantRls(qi, t, tx);
    });
  },
  async down(qi) {
    for (const t of ['rbac_audit_logs', 'user_roles', 'role_permissions', 'roles', 'permission_rights', 'permission_modules', 'permission_groups'])
      await qi.sequelize.query(`DROP TABLE IF EXISTS ${t} CASCADE`);
    await qi.sequelize.query('DROP FUNCTION IF EXISTS rbac_check_parent()');
    await qi.sequelize.query('ALTER TABLE organization_members DROP COLUMN authz_version');
    await qi.sequelize.query('ALTER TABLE organizations DROP COLUMN authz_version');
  },
};
