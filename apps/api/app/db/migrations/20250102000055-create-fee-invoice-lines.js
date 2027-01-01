'use strict';
const h = require('../migrationHelpers');
const { Op, id, uuid, str, num, createdAt, orgId, pg } = h;
// Immutable lines of a fee invoice.
const fk = (field, table) => ({ fields: ['organization_id', field], table });
module.exports = {
  async up(qi) {
    await qi.sequelize.transaction(async (tx) => {
      await h.table(
        qi,
        tx,
        'fee_invoice_lines',
        {
          id,
          organization_id: orgId,
          invoice_id: uuid({ required: true }),
          category_id: uuid(),
          description: str(200, { required: true }),
          amount: num(12, 2, { required: true }),
          fine_id: uuid(),
          created_at: createdAt,
        },
        {
          checks: [{ fields: ['amount'], where: { amount: { [Op.gt]: 0 } } }],
          fks: [fk('invoice_id', 'fee_invoices'), fk('category_id', 'fee_categories')],
        },
      );
      await h.index(qi, tx, 'fee_invoice_lines', 'fee_invoice_lines_idx', [
        'organization_id',
        'invoice_id',
      ]);
      await h.makeImmutable(qi, 'fee_invoice_lines', tx);
      await pg.revoke(qi, tx, 'UPDATE, DELETE', 'fee_invoice_lines', 'hms_app');
      await h.enableTenantRls(qi, 'fee_invoice_lines', tx);
    });
  },
  async down(qi) {
    await qi.dropTable('fee_invoice_lines', { cascade: true });
  },
};
