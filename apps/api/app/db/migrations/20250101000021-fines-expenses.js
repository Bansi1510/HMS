'use strict';
const h = require('../migrationHelpers');
const { Op, uuid, str, date, num, ts, createdAt, updatedAt, createdBy } = h;
// fines (a charge raised against a student; billed on the next invoice or waived) and expenses (hostel running costs, approval flow).
const fk = (field, table) => ({ fields: ['organization_id', field], table });
const positive = { fields: ['amount'], where: { amount: { [Op.gt]: 0 } } };
module.exports = {
  async up(qi) {
    await qi.sequelize.transaction(async (tx) => {
      await h.tenantTable(
        qi,
        tx,
        'fines',
        {
          student_id: uuid({ required: true }),
          hostel_id: uuid(),
          amount: num(12, 2, { required: true }),
          reason: str(300, { required: true }),
          status: str(10, { required: true, default: 'open' }),
          invoice_id: uuid(),
          waived_by: createdBy,
          waived_at: ts(),
          waive_reason: str(300),
          created_by: createdBy,
          created_at: createdAt,
          updated_at: updatedAt,
        },
        {
          checks: [positive, ['status', ['open', 'invoiced', 'waived']]],
          fks: [
            fk('student_id', 'students'),
            fk('hostel_id', 'hostels'),
            fk('invoice_id', 'fee_invoices'),
          ],
        },
      );
      await h.index(qi, tx, 'fines', 'fines_student_idx', [
        'organization_id',
        'student_id',
        'status',
      ]);
      await h.addUpdatedAtTrigger(qi, 'fines', tx);
      await h.enableTenantRls(qi, 'fines', tx);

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
          ...h.softTail,
        },
        {
          checks: [positive, ['status', ['pending', 'approved', 'rejected']]],
          fks: [fk('hostel_id', 'hostels')],
        },
      );
      await h.index(
        qi,
        tx,
        'expenses',
        'expenses_list_idx',
        ['organization_id', 'hostel_id', h.desc('expense_date')],
        { where: h.live },
      );
      await h.addUpdatedAtTrigger(qi, 'expenses', tx);
      await h.enableTenantRls(qi, 'expenses', tx);
    });
  },
  async down(qi) {
    await qi.dropTable('expenses', { cascade: true });
    await qi.dropTable('fines', { cascade: true });
  },
};
