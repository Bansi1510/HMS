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
// Tenants may only create payments as 'created'/'pending_verification'; they can never mark money as paid.
module.exports = {
  async up(qi) {
    await qi.sequelize.transaction(async (tx) => {
      await h.table(
        qi,
        tx,
        'subscription_payments',
        {
          id,
          organization_id: orgId,
          invoice_id: uuid({ required: true }),
          method: str(10, { required: true }),
          amount: money({ required: true }),
          currency: chr(3, { required: true, default: 'INR' }),
          status: str(20, { required: true }),
          razorpay_order_id: str(60, { unique: true }),
          razorpay_payment_id: str(60, { unique: true }),
          failure_reason: str(200),
          created_by: createdBy,
          paid_at: ts(),
          created_at: createdAt,
          updated_at: updatedAt,
        },
        {
          fks: [{ fields: ['organization_id', 'invoice_id'], table: 'subscription_invoices' }],
          uniques: [['organization_id', 'id']],
          checks: [
            ['method', ['razorpay', 'manual']],
            { fields: ['amount'], where: { amount: { [Op.gt]: 0 } } },
            [
              'status',
              ['created', 'pending_verification', 'succeeded', 'failed', 'rejected', 'mismatch'],
            ],
          ],
        },
      );
      await h.index(qi, tx, 'subscription_payments', 'sub_payments_invoice_idx', [
        'organization_id',
        'invoice_id',
      ]);
      await h.addUpdatedAtTrigger(qi, 'subscription_payments', tx);

      await pg.enableRls(qi, tx, 'subscription_payments');
      await pg.createPolicy(qi, tx, 'subscription_payments', 'pay_sel', {
        command: 'SELECT',
        using: own,
      });
      await pg.createPolicy(qi, tx, 'subscription_payments', 'pay_ins', {
        command: 'INSERT',
        check: `${own} AND status IN ('created','pending_verification')`,
      });
      await pg.createPolicy(qi, tx, 'subscription_payments', 'pay_upd', {
        command: 'UPDATE',
        using: own,
        check: `${own} AND status IN ('created','pending_verification')`,
      });

      await pg.revoke(qi, tx, 'ALL', 'subscription_payments', 'hms_app');
      await pg.grant(qi, tx, 'SELECT, INSERT', 'subscription_payments', 'hms_app');
      await pg.grant(
        qi,
        tx,
        'UPDATE (razorpay_order_id, updated_at)',
        'subscription_payments',
        'hms_app',
      );
      await pg.ifRoleExists(qi, tx, 'hms_platform', [
        G('INSERT, UPDATE', 'subscription_payments', 'hms_platform'),
      ]);
    });
  },
  async down(qi) {
    await qi.dropTable('subscription_payments', { cascade: true });
  },
};
