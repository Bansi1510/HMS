'use strict';
const h = require('../migrationHelpers');
const { Op, id, uuid, str, num, createdAt, orgId, createdBy, pg } = h;
// deposit_transactions: append-only ledger; corrections are new rows, never edits.
module.exports = {
  async up(qi) {
    await qi.sequelize.transaction(async (tx) => {
      await h.table(
        qi,
        tx,
        'deposit_transactions',
        {
          id,
          organization_id: orgId,
          deposit_id: uuid({ required: true }),
          kind: str(10, { required: true }),
          amount: num(12, 2, { required: true }),
          receipt_no: str(30, { required: true }),
          mode: str(10),
          reference: str(100),
          note: str(300),
          actor_user_id: createdBy,
          created_at: createdAt,
        },
        {
          checks: [
            ['kind', ['collect', 'refund', 'forfeit']],
            { fields: ['amount'], where: { amount: { [Op.gt]: 0 } } },
            ['mode', ['cash', 'upi', 'bank', 'cheque', 'card']],
          ],
          fks: [{ fields: ['organization_id', 'deposit_id'], table: 'security_deposits' }],
        },
      );
      await h.index(
        qi,
        tx,
        'deposit_transactions',
        'deposit_tx_receipt_uq',
        ['organization_id', 'receipt_no'],
        { unique: true },
      );
      await h.index(qi, tx, 'deposit_transactions', 'deposit_tx_idx', [
        'organization_id',
        'deposit_id',
        'created_at',
      ]);
      await h.makeImmutable(qi, 'deposit_transactions', tx); // corrections are new rows, never edits
      await pg.revoke(qi, tx, 'UPDATE, DELETE', 'deposit_transactions', 'hms_app');
      await h.enableTenantRls(qi, 'deposit_transactions', tx);
    });
  },
  async down(qi) {
    await qi.dropTable('deposit_transactions', { cascade: true });
  },
};
