'use strict';
const h = require('../migrationHelpers');
const { Op, id, uuid, str, num, createdAt, orgId, createdBy, pg } = h;
// fee_payments: append-only money ledger (payments in, refunds out). Corrections are new rows, never edits.
// fee_payment_allocations: which invoice each payment/refund touched.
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
        { unique: true },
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

      await h.table(
        qi,
        tx,
        'fee_payment_allocations',
        {
          id,
          organization_id: orgId,
          payment_id: uuid({ required: true }),
          invoice_id: uuid({ required: true }),
          amount: num(12, 2, { required: true }),
          created_at: createdAt,
        },
        {
          checks: [{ fields: ['amount'], where: { amount: { [Op.gt]: 0 } } }],
          fks: [fk('payment_id', 'fee_payments'), fk('invoice_id', 'fee_invoices')],
        },
      );
      await h.index(qi, tx, 'fee_payment_allocations', 'fee_alloc_payment_idx', [
        'organization_id',
        'payment_id',
      ]);
      await h.index(qi, tx, 'fee_payment_allocations', 'fee_alloc_invoice_idx', [
        'organization_id',
        'invoice_id',
      ]);
      await h.makeImmutable(qi, 'fee_payment_allocations', tx);
      await pg.revoke(qi, tx, 'UPDATE, DELETE', 'fee_payment_allocations', 'hms_app');
      await h.enableTenantRls(qi, 'fee_payment_allocations', tx);
    });
  },
  async down(qi) {
    await qi.dropTable('fee_payment_allocations', { cascade: true });
    await qi.dropTable('fee_payments', { cascade: true });
  },
};
