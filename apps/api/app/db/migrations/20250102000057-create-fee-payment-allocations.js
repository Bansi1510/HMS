'use strict';
const h = require('../migrationHelpers');
const { Op, id, uuid, num, createdAt, orgId, pg } = h;
// Which invoice each payment/refund touched. Append-only.
const fk = (field, table) => ({ fields: ['organization_id', field], table });
module.exports = {
  async up(qi) {
    await qi.sequelize.transaction(async (tx) => {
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
  },
};
