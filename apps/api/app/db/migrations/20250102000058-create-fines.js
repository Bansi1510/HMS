'use strict';
const h = require('../migrationHelpers');
const { Op, uuid, str, num, ts, createdAt, updatedAt, createdBy } = h;
// A charge raised against a student; billed on the next invoice or waived.
const fk = (field, table) => ({ fields: ['organization_id', field], table });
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
          checks: [
            { fields: ['amount'], where: { amount: { [Op.gt]: 0 } } },
            ['status', ['open', 'invoiced', 'waived']],
          ],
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
    });
  },
  async down(qi) {
    await qi.dropTable('fines', { cascade: true });
  },
};
