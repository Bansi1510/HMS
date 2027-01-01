'use strict';
const h = require('../migrationHelpers');
const { Op, uuid, str, date, num, ts, createdBy, softTail } = h;
// Hostel running costs, with an approval flow.
module.exports = {
  async up(qi) {
    await qi.sequelize.transaction(async (tx) => {
      await h.tenantTable(
        qi,
        tx,
        'expenses',
        {
          hostel_id: uuid(),
          category: str(60, { required: true }),
          title: str(150, { required: true }),
          vendor: str(150),
          amount: num(12, 2, { required: true }),
          expense_date: date({ required: true }),
          status: str(10, { required: true, default: 'pending' }),
          decided_by: createdBy,
          decided_at: ts(),
          decision_note: str(300),
          ...softTail,
        },
        {
          checks: [
            { fields: ['amount'], where: { amount: { [Op.gt]: 0 } } },
            ['status', ['pending', 'approved', 'rejected']],
          ],
          fks: [{ fields: ['organization_id', 'hostel_id'], table: 'hostels' }],
        },
      );
      await h.index(
        qi,
        tx,
        'expenses',
        'expenses_list_idx',
        ['organization_id', 'hostel_id', h.desc('expense_date')],
        {
          where: h.live,
        },
      );
      await h.addUpdatedAtTrigger(qi, 'expenses', tx);
      await h.enableTenantRls(qi, 'expenses', tx);
    });
  },
  async down(qi) {
    await qi.dropTable('expenses', { cascade: true });
  },
};
