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
// NOTE: carries both policy pairs of the original schema (mpr_sel/mpr_ins and manual_payment_requests_sel/_ins) so the schema stays identical.
module.exports = {
  async up(qi) {
    await qi.sequelize.transaction(async (tx) => {
      await h.table(
        qi,
        tx,
        'manual_payment_requests',
        {
          id,
          organization_id: orgId,
          payment_id: uuid({ required: true }),
          invoice_id: uuid({ required: true }),
          reference: str(100, { required: true }),
          amount: money({ required: true }),
          paid_on: date({ required: true }),
          proof_file_id: uuid(),
          note: str(300),
          status: str(10, { required: true, default: 'pending' }),
          reviewed_by: uuid({ ref: 'platform_admins' }),
          reviewed_at: ts(),
          review_note: str(300),
          created_by: createdBy,
          created_at: createdAt,
          updated_at: updatedAt,
        },
        {
          fks: [{ fields: ['organization_id', 'payment_id'], table: 'subscription_payments' }],
          uniques: [['organization_id', 'id']],
          checks: [
            { fields: ['amount'], where: { amount: { [Op.gt]: 0 } } },
            ['status', ['pending', 'approved', 'rejected']],
          ],
        },
      );
      // The same bank reference cannot back two live requests (blocks replay of one transfer).
      await h.index(
        qi,
        tx,
        'manual_payment_requests',
        'manual_reference_uq',
        [h.lower('reference')],
        {
          unique: true,
          where: { status: { [Op.ne]: 'rejected' } },
        },
      );
      await h.addUpdatedAtTrigger(qi, 'manual_payment_requests', tx);

      await pg.enableRls(qi, tx, 'manual_payment_requests');
      await pg.createPolicy(qi, tx, 'manual_payment_requests', 'mpr_sel', {
        command: 'SELECT',
        using: own,
      });
      await pg.createPolicy(qi, tx, 'manual_payment_requests', 'mpr_ins', {
        command: 'INSERT',
        check: `${own} AND status = 'pending'`,
      });
      await pg.createPolicy(qi, tx, 'manual_payment_requests', 'manual_payment_requests_sel', {
        command: 'SELECT',
        using: own,
      });
      await pg.createPolicy(qi, tx, 'manual_payment_requests', 'manual_payment_requests_ins', {
        command: 'INSERT',
        check: `${own} AND status = 'pending' AND reviewed_by IS NULL AND reviewed_at IS NULL`,
      });

      await pg.revoke(qi, tx, 'ALL', 'manual_payment_requests', 'hms_app');
      await pg.grant(qi, tx, 'SELECT, INSERT', 'manual_payment_requests', 'hms_app');
      await pg.ifRoleExists(qi, tx, 'hms_platform', [
        G('INSERT, UPDATE', 'manual_payment_requests', 'hms_platform'),
      ]);
    });
  },
  async down(qi) {
    await qi.dropTable('manual_payment_requests', { cascade: true });
  },
};
