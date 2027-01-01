'use strict';
const h = require('../migrationHelpers');
const { Op, uuid, str, date, num, createdAt, createdBy } = h;
// Append-only stock ledger. quantity is signed (+ in, - out); balance_after is the item's stock after this row.
// Rows are never edited or deleted: a mistake is corrected by a reversal row that points at the original.
module.exports = {
  async up(qi) {
    await qi.sequelize.transaction(async (tx) => {
      await h.tenantTable(
        qi,
        tx,
        'stock_movements',
        {
          hostel_id: uuid({ required: true }),
          item_id: uuid({ required: true }),
          type: str(10, { required: true }),
          quantity: num(12, 3, { required: true }),
          balance_after: num(12, 3, { required: true }),
          unit_cost: num(12, 2, { required: true, default: 0 }),
          reference: str(80),
          reason: str(300),
          moved_on: date({ required: true }),
          purchase_order_id: uuid(),
          reverses_movement_id: uuid(),
          created_by: createdBy,
          created_at: createdAt,
        },
        {
          checks: [
            ['type', ['in', 'out', 'adjust', 'reversal']],
            { fields: ['quantity'], where: { quantity: { [Op.ne]: 0 } } },
            { fields: ['balance_after'], where: { balance_after: { [Op.gte]: 0 } } },
          ],
          fks: [
            { fields: ['organization_id', 'hostel_id'], table: 'hostels' },
            { fields: ['organization_id', 'item_id'], table: 'inventory_items' },
            { fields: ['organization_id', 'purchase_order_id'], table: 'purchase_orders' },
            {
              fields: ['organization_id', 'reverses_movement_id'],
              table: 'stock_movements',
            },
          ],
        },
      );
      await h.index(qi, tx, 'stock_movements', 'stock_mv_item_idx', [
        'organization_id',
        'item_id',
        h.desc('created_at'),
      ]);
      await h.index(qi, tx, 'stock_movements', 'stock_mv_hostel_idx', [
        'organization_id',
        'hostel_id',
        h.desc('moved_on'),
      ]);
      // a movement can be reversed only once
      await h.index(
        qi,
        tx,
        'stock_movements',
        'stock_mv_reverses_uq',
        ['organization_id', 'reverses_movement_id'],
        { unique: true, where: { reverses_movement_id: { [Op.ne]: null } } },
      );
      await h.makeImmutable(qi, 'stock_movements', tx);
      await h.enableTenantRls(qi, 'stock_movements', tx);
    });
  },
  async down(qi) {
    await qi.dropTable('stock_movements', { cascade: true });
  },
};
