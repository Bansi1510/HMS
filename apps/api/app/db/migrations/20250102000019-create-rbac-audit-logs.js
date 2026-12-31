'use strict';
const h = require('../migrationHelpers');
const { id, uuid, str, json, createdAt, orgId, createdBy } = h;
module.exports = {
  async up(qi) {
    await qi.sequelize.transaction(async (tx) => {
      await h.table(qi, tx, 'rbac_audit_logs', {
        id,
        organization_id: orgId,
        actor_user_id: createdBy,
        action: str(60, { required: true }),
        entity: str(40, { required: true }),
        entity_id: uuid(),
        before: json(),
        after: json(),
        created_at: createdAt,
      });
      await h.index(qi, tx, 'rbac_audit_logs', 'rbac_audit_org_idx', [
        'organization_id',
        h.desc('created_at'),
      ]);
      await h.makeImmutable(qi, 'rbac_audit_logs', tx);
      await h.enableTenantRls(qi, 'rbac_audit_logs', tx);
    });
  },
  async down(qi) {
    await qi.dropTable('rbac_audit_logs', { cascade: true });
  },
};
