'use strict';
const h = require('../migrationHelpers');
const { Op, uuid, str, num, createdAt, createdBy, pg } = h;
// Append-only money ledger (payments in, refunds out). Corrections are new rows, never edits.
const fk = (field, table) => ({ fields: ['organization_id', field], table });
module.exports = {
  async up(qi) {
    await qi.sequelize.transaction(async (tx) => {
      await h.tenantTable(
        qi,
        tx,
        'fee_payments',
        {
          receipt_no: str(30, { required: true }),
          student_id: uuid({ required: true }),
          hostel_id: uuid(),
          kind: str(10, { required: true, default: 'payment' }),
          amount: num(12, 2, { required: true }),
          mode: str(10, { required: true }),
          reference: str(100),
          note: str(300),
          refund_of_id: uuid(),
          actor_user_id: createdBy,
          created_at: createdAt,
        },
        {
          checks: [
            ['kind', ['payment', 'refund']],
            { fields: ['amount'], where: { amount: { [Op.gt]: 0 } } },
            ['mode', ['cash', 'upi', 'bank', 'cheque', 'card']],
          ],
          fks: [
            fk('student_id', 'students'),
            fk('hostel_id', 'hostels'),
            fk('refund_of_id', 'fee_payments'),
          ],
        },
      );
      await h.index(
        qi,
        tx,
        'fee_payments',
        'fee_payments_receipt_uq',
        ['organization_id', 'receipt_no'],
        {
          unique: true,
        },
      );
      await h.index(qi, tx, 'fee_payments', 'fee_payments_student_idx', [
        'organization_id',
        'student_id',
        h.desc('created_at'),
      ]);
      await h.index(qi, tx, 'fee_payments', 'fee_payments_list_idx', [
        'organization_id',
        'hostel_id',
        h.desc('created_at'),
      ]);
      await h.makeImmutable(qi, 'fee_payments', tx);
      await pg.revoke(qi, tx, 'UPDATE, DELETE', 'fee_payments', 'hms_app');
      await h.enableTenantRls(qi, 'fee_payments', tx);
    });
  },
  async down(qi) {
    await qi.dropTable('fee_payments', { cascade: true });
  },
};
