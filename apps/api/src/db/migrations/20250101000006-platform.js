'use strict';
const { addUpdatedAtTrigger, makeImmutable } = require('../migrationHelpers');
module.exports = {
  async up(qi) {
    await qi.sequelize.transaction(async (tx) => {
      const q = (s) => qi.sequelize.query(s, { transaction: tx });
      // Platform (Super Admin) identities are a SEPARATE realm from tenant users.
      await q(`CREATE TABLE platform_admins (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        mobile varchar(20) NOT NULL UNIQUE,
        name varchar(150) NOT NULL,
        email varchar(255),
        role varchar(20) NOT NULL DEFAULT 'super_admin' CHECK (role IN ('super_admin','support')),
        status varchar(20) NOT NULL DEFAULT 'active' CHECK (status IN ('active','disabled')),
        last_login_at timestamptz,
        created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
      )`);
      await q(`CREATE TABLE platform_admin_sessions (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        admin_id uuid NOT NULL REFERENCES platform_admins(id) ON DELETE CASCADE,
        refresh_hash char(64) NOT NULL, prev_refresh_hash char(64),
        refresh_expires_at timestamptz NOT NULL,
        ip varchar(64), user_agent varchar(300),
        last_seen_at timestamptz NOT NULL DEFAULT now(),
        revoked_at timestamptz, revoked_reason varchar(40),
        created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
      )`);
      await q('CREATE INDEX platform_sessions_admin_idx ON platform_admin_sessions (admin_id) WHERE revoked_at IS NULL');
      await q(`CREATE TABLE platform_audit_logs (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        admin_id uuid REFERENCES platform_admins(id),
        action varchar(80) NOT NULL,
        target_type varchar(40), target_id uuid,
        organization_id uuid,
        detail jsonb, ip varchar(64), request_id varchar(64),
        created_at timestamptz NOT NULL DEFAULT now()
      )`);
      await q('CREATE INDEX platform_audit_created_idx ON platform_audit_logs (created_at DESC)');
      await q('CREATE INDEX platform_audit_org_idx ON platform_audit_logs (organization_id, created_at DESC)');
      await addUpdatedAtTrigger(qi, 'platform_admins', tx);
      await addUpdatedAtTrigger(qi, 'platform_admin_sessions', tx);
      await makeImmutable(qi, 'platform_audit_logs', tx);

      // hms_app (tenant runtime) must NEVER touch platform tables.
      await q('REVOKE ALL ON platform_admins, platform_admin_sessions, platform_audit_logs FROM hms_app');

      // Least-privilege grants for the platform role (created by scripts/bootstrapDb.js).
      await q(`DO $$ BEGIN IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='hms_platform') THEN
        GRANT USAGE ON SCHEMA public TO hms_platform;
        GRANT SELECT ON ALL TABLES IN SCHEMA public TO hms_platform;
        GRANT SELECT, INSERT, UPDATE ON platform_admins TO hms_platform;
        GRANT SELECT, INSERT, UPDATE ON platform_admin_sessions TO hms_platform;
        GRANT SELECT, INSERT ON platform_audit_logs TO hms_platform;
        GRANT UPDATE (status, updated_at) ON organizations TO hms_platform;
        GRANT SELECT, INSERT, UPDATE ON otp_requests TO hms_platform;
        GRANT INSERT ON login_history TO hms_platform;
        ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT ON TABLES TO hms_platform;
      END IF; END $$`);
    });
  },
  async down(qi) {
    for (const t of ['platform_audit_logs', 'platform_admin_sessions', 'platform_admins']) await qi.sequelize.query(`DROP TABLE IF EXISTS ${t} CASCADE`);
  },
};
