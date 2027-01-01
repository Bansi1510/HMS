'use strict';
const h = require('../migrationHelpers');
const { Op, uuid, str, bool, num } = h;
// Consumable stock items per hostel. current_stock is only ever changed by stock_movements (never edited directly)
// and can never go below zero.
module.exports = {
  async up(qi) {
    await qi.sequelize.transaction(async (tx) => {
      await h.tenantTable(
        qi,
        tx,
        'inventory_items',
        {
          hostel_id: uuid({ required: true }),
          code: str(30, { required: true }),
          name: str(120, { required: true }),
          category: str(20, { required: true, default: 'other' }),
          unit: str(16, { required: true, default: 'pcs' }),
          min_stock: num(12, 3, { required: true, default: 0 }),
          current_stock: num(12, 3, { required: true, default: 0 }),
          unit_cost: num(12, 2, { required: true, default: 0 }),
          is_active: bool({ required: true, default: true }),
          ...h.softTail,
        },
        {
          checks: [
            [
              'category',
              [
                'grocery',
                'cleaning',
                'stationery',
                'electrical',
                'plumbing',
                'linen',
                'kitchen',
                'other',
              ],
            ],
            { fields: ['min_stock'], where: { min_stock: { [Op.gte]: 0 } } },
            { fields: ['current_stock'], where: { current_stock: { [Op.gte]: 0 } } },
            { fields: ['unit_cost'], where: { unit_cost: { [Op.gte]: 0 } } },
          ],
          fks: [{ fields: ['organization_id', 'hostel_id'], table: 'hostels' }],
        },
      );
      await h.index(
        qi,
        tx,
        'inventory_items',
        'inv_item_code_uq',
        ['organization_id', h.lower('code')],
        { unique: true, where: h.live },
      );
      await h.index(qi, tx, 'inventory_items', 'inv_item_hostel_idx', [
        'organization_id',
        'hostel_id',
        'category',
      ]);
      await h.addUpdatedAtTrigger(qi, 'inventory_items', tx);
      await h.enableTenantRls(qi, 'inventory_items', tx);
    });
  },
  async down(qi) {
    await qi.dropTable('inventory_items', { cascade: true });
  },
};
