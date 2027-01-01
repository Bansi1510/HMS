'use strict';
const h = require('../migrationHelpers');
const { Op, uuid, str, text, date, num, ts, createdBy } = h;
// Purchase orders: draft -> approved -> received (stock-in movements are created on receipt) or cancelled.
module.exports = {
  async up(qi) {
    await qi.sequelize.transaction(async (tx) => {
      await h.tenantTable(
        qi,
        tx,
        'purchase_orders',
        {
          hostel_id: uuid({ required: true }),
          vendor_id: uuid({ required: true }),
          po_no: str(30, { required: true }),
          status: str(10, { required: true, default: 'draft' }),
          order_date: date({ required: true }),
          expected_on: date(),
          total_amount: num(12, 2, { required: true, default: 0 }),
          notes: text(),
          approved_by: createdBy,
          approved_at: ts(),
          received_on: date(),
          received_by: createdBy,
          cancel_reason: str(300),
          ...h.softTail,
        },
        {
          checks: [
            ['status', ['draft', 'approved', 'received', 'cancelled']],
            { fields: ['total_amount'], where: { total_amount: { [Op.gte]: 0 } } },
          ],
          fks: [
            { fields: ['organization_id', 'hostel_id'], table: 'hostels' },
            { fields: ['organization_id', 'vendor_id'], table: 'vendors' },
          ],
        },
      );
      await h.index(qi, tx, 'purchase_orders', 'po_no_uq', ['organization_id', h.lower('po_no')], {
        unique: true,
        where: h.live,
      });
      await h.index(qi, tx, 'purchase_orders', 'po_hostel_idx', [
        'organization_id',
        'hostel_id',
        'status',
      ]);
      await h.addUpdatedAtTrigger(qi, 'purchase_orders', tx);
      await h.enableTenantRls(qi, 'purchase_orders', tx);
    });
  },
  async down(qi) {
    await qi.dropTable('purchase_orders', { cascade: true });
  },
};
