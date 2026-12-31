'use strict';
const h = require('../migrationHelpers');
const { id, uuid, str, int, bool, createdAt, updatedAt, orgId } = h;
// Per-organization menu overrides (College-ERP style Menu Order).
module.exports = {
  async up(qi) {
    await qi.sequelize.transaction(async (tx) => {
      await h.table(
        qi,
        tx,
        'menu_overrides',
        {
          id,
          organization_id: orgId,
          node_type: str(10, { required: true }),
          node_id: uuid({ required: true }),
          label: str(120),
          icon: str(60),
          sort_order: int(),
          is_active: bool(),
          created_at: createdAt,
          updated_at: updatedAt,
        },
        {
          checks: [['node_type', ['group', 'module']]],
          uniques: [['organization_id', 'node_type', 'node_id']],
        },
      );
      await h.addUpdatedAtTrigger(qi, 'menu_overrides', tx);
      await h.enableTenantRls(qi, 'menu_overrides', tx);
    });
  },
  async down(qi) {
    await qi.dropTable('menu_overrides', { cascade: true });
  },
};
