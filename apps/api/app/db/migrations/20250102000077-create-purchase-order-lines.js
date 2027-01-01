'use strict';
const h = require('../migrationHelpers');
const { Op, uuid, num, createdAt, updatedAt } = h;
// Lines of a purchase order (replaced as a whole while the order is a draft, frozen afterwards).
module.exports = {
  async up(qi) {
    await qi.sequelize.transaction(async (tx) => {
      await h.tenantTable(
        qi,
        tx,
        'purchase_order_lines',
        {
          purchase_order_id: uuid({ required: true }),
          item_id: uuid({ required: true }),
          quantity: num(12, 3, { required: true }),
          unit_cost: num(12, 2, { required: true }),
          line_total: num(12, 2, { required: true }),
          created_at: createdAt,
          updated_at: updatedAt,
        },
        {
          checks: [
            { fields: ['quantity'], where: { quantity: { [Op.gt]: 0 } } },
            { fields: ['unit_cost'], where: { unit_cost: { [Op.gte]: 0 } } },
            { fields: ['line_total'], where: { line_total: { [Op.gte]: 0 } } },
          ],
          fks: [
            { fields: ['organization_id', 'purchase_order_id'], table: 'purchase_orders' },
            { fields: ['organization_id', 'item_id'], table: 'inventory_items' },
          ],
        },
      );
      await h.index(qi, tx, 'purchase_order_lines', 'po_line_po_idx', [
        'organization_id',
        'purchase_order_id',
      ]);
      await h.addUpdatedAtTrigger(qi, 'purchase_order_lines', tx);
      await h.enableTenantRls(qi, 'purchase_order_lines', tx);
    });
  },
  async down(qi) {
    await qi.dropTable('purchase_order_lines', { cascade: true });
  },
};
