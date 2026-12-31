'use strict';
const h = require('../migrationHelpers');
const { id, uuid, str, json, createdAt, orgId } = h;
// Append-only tenant audit trail.
module.exports = {
  async up(qi) {
    await qi.sequelize.transaction(async (tx) => {
      await h.table(qi, tx, 'audit_logs', {
        id,
        organization_id: orgId,
        actor_user_id: uuid({ ref: 'users' }),
        action: str(100, { required: true }),
        entity: str(80),
        entity_id: str(64),
        diff: json(),
        ip: str(64),
        request_id: str(64),
        created_at: createdAt,
      });
      await h.index(qi, tx, 'audit_logs', 'audit_logs_org_created_idx', [
        'organization_id',
        h.desc('created_at'),
      ]);
      await h.index(qi, tx, 'audit_logs', 'audit_logs_entity_idx', [
        'organization_id',
        'entity',
        'entity_id',
      ]);
      await h.makeImmutable(qi, 'audit_logs', tx);
      await h.enableTenantRls(qi, 'audit_logs', tx);
    });
  },
  async down(qi) {
    await qi.dropTable('audit_logs', { cascade: true });
  },
};
