'use strict';
const h = require('../migrationHelpers');
const { id, uuid, str, json, createdAt, pg } = h;
module.exports = {
  async up(qi) {
    await qi.sequelize.transaction(async (tx) => {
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
      await h.makeImmutable(qi, 'platform_audit_logs', tx);
      await pg.revoke(qi, tx, 'ALL', 'platform_audit_logs', 'hms_app');
      await pg.ifRoleExists(qi, tx, 'hms_platform', [
        pg.sqlGrant('SELECT, INSERT', 'platform_audit_logs', 'hms_platform'),
      ]);
    });
  },
  async down(qi) {
    await qi.dropTable('platform_audit_logs', { cascade: true });
  },
};
