'use strict';
const h = require('../migrationHelpers');
const { id, uuid, str, chr, json, ts, createdAt, updatedAt, pg } = h;
// Platform (Super Admin) identities are a SEPARATE realm from tenant users.
module.exports = {
  async up(qi) {
    await qi.sequelize.transaction(async (tx) => {
      await h.table(
        qi,
        tx,
        'platform_admins',
        {
          id,
          mobile: str(20, { required: true, unique: true }),
          name: str(150, { required: true }),
          email: str(255),
          role: str(20, { required: true, default: 'super_admin' }),
          status: str(20, { required: true, default: 'active' }),
          last_login_at: ts(),
          created_at: createdAt,
          updated_at: updatedAt,
        },
        {
          checks: [
            ['role', ['super_admin', 'support']],
            ['status', ['active', 'disabled']],
          ],
        },
      );

      await h.table(qi, tx, 'platform_admin_sessions', {
        id,
        admin_id: uuid({ required: true, ref: 'platform_admins', onDelete: 'CASCADE' }),
        refresh_hash: chr(64, { required: true }),
        prev_refresh_hash: chr(64),
        refresh_expires_at: ts({ required: true }),
        ip: str(64),
        user_agent: str(300),
        last_seen_at: createdAt,
        revoked_at: ts(),
        revoked_reason: str(40),
        created_at: createdAt,
        updated_at: updatedAt,
      });
      await h.index(
        qi,
        tx,
        'platform_admin_sessions',
        'platform_sessions_admin_idx',
        ['admin_id'],
        { where: { revoked_at: null } },
      );

      await h.table(qi, tx, 'platform_audit_logs', {
        id,
        admin_id: uuid({ ref: 'platform_admins' }),
        action: str(80, { required: true }),
        target_type: str(40),
        target_id: uuid(),
        organization_id: uuid(),
        detail: json(),
        ip: str(64),
        request_id: str(64),
        created_at: createdAt,
      });
      await h.index(qi, tx, 'platform_audit_logs', 'platform_audit_created_idx', [
        h.desc('created_at'),
      ]);
      await h.index(qi, tx, 'platform_audit_logs', 'platform_audit_org_idx', [
        'organization_id',
        h.desc('created_at'),
      ]);
      await h.addUpdatedAtTrigger(qi, 'platform_admins', tx);
      await h.addUpdatedAtTrigger(qi, 'platform_admin_sessions', tx);
      await h.makeImmutable(qi, 'platform_audit_logs', tx);

      // hms_app (tenant runtime) must NEVER touch platform tables.
      await pg.revoke(
        qi,
        tx,
        'ALL',
        'platform_admins, platform_admin_sessions, platform_audit_logs',
        'hms_app',
      );

      // Least-privilege grants for the platform role (created by scripts/bootstrapDb.js).
      const schema = await pg.currentSchema(qi, tx);
      const G = pg.sqlGrant;
      await pg.ifRoleExists(qi, tx, 'hms_platform', [
        `GRANT USAGE ON SCHEMA ${schema} TO hms_platform`,
        `GRANT SELECT ON ALL TABLES IN SCHEMA ${schema} TO hms_platform`,
        G('SELECT, INSERT, UPDATE', 'platform_admins', 'hms_platform'),
        G('SELECT, INSERT, UPDATE', 'platform_admin_sessions', 'hms_platform'),
        G('SELECT, INSERT', 'platform_audit_logs', 'hms_platform'),
        G('UPDATE (status, updated_at)', 'organizations', 'hms_platform'),
        G('SELECT, INSERT, UPDATE', 'otp_requests', 'hms_platform'),
        G('INSERT', 'login_history', 'hms_platform'),
        `ALTER DEFAULT PRIVILEGES IN SCHEMA ${schema} GRANT SELECT ON TABLES TO hms_platform`,
      ]);
    });
  },
  async down(qi) {
    for (const t of ['platform_audit_logs', 'platform_admin_sessions', 'platform_admins'])
      await qi.dropTable(t, { cascade: true });
  },
};
