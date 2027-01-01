'use strict';
const h = require('../migrationHelpers');
const {
  T,
  Op,
  literal,
  id,
  uuid,
  str,
  chr,
  text,
  int,
  bool,
  json,
  date,
  num,
  ts,
  col,
  createdAt,
  updatedAt,
  orgId,
  createdBy,
  pg,
} = h;
const gte0 = (f) => ({ fields: [f], where: { [f]: { [Op.gte]: 0 } } });
const money = (o) => num(14, 2, o);
const own = 'organization_id = app_org_id()';
const G = pg.sqlGrant;
// Append-only gateway ledger. Tenants may READ it and insert only the order rows their own actions create.
module.exports = {
  async up(qi) {
    await qi.sequelize.transaction(async (tx) => {
      await h.table(
        qi,
        tx,
        'payment_transactions',
        {
          id,
          organization_id: orgId,
          payment_id: uuid(),
          gateway: str(10, { required: true }),
          type: str(10, { required: true }),
          gateway_ref: str(80),
          amount: money(),
          status: str(20),
          raw: json(),
          created_at: createdAt,
        },
        { checks: [['type', ['order', 'payment', 'refund', 'manual']]] },
      );
      await h.index(qi, tx, 'payment_transactions', 'payment_tx_idx', [
        'organization_id',
        h.desc('created_at'),
      ]);
      await h.makeImmutable(qi, 'payment_transactions', tx);

      await pg.enableRls(qi, tx, 'payment_transactions');
      await pg.createPolicy(qi, tx, 'payment_transactions', 'payment_transactions_sel', {
        command: 'SELECT',
        using: own,
      });
      await pg.createPolicy(qi, tx, 'payment_transactions', 'payment_transactions_ins', {
        command: 'INSERT',
        check: `${own} AND type = 'order' AND status = 'created'`,
      });

      await pg.revoke(qi, tx, 'ALL', 'payment_transactions', 'hms_app');
      await pg.grant(qi, tx, 'SELECT, INSERT', 'payment_transactions', 'hms_app');
      await pg.ifRoleExists(qi, tx, 'hms_platform', [
        G('INSERT', 'payment_transactions', 'hms_platform'),
      ]);
    });
  },
  async down(qi) {
    await qi.dropTable('payment_transactions', { cascade: true });
  },
};
