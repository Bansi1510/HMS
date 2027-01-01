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
// Tenants may only create subscriptions as trials; every other change goes through the platform role.
module.exports = {
  async up(qi) {
    await qi.sequelize.transaction(async (tx) => {
      await h.table(
        qi,
        tx,
        'organization_subscriptions',
        {
          id,
          organization_id: orgId,
          plan_id: uuid({ required: true, ref: 'plans' }),
          status: str(12, { required: true }),
          billing_cycle: str(10),
          trial_ends_at: ts(),
          current_period_start: createdAt,
          current_period_end: ts({ required: true }),
          grace_ends_at: ts(),
          cancel_at_period_end: bool({ required: true, default: false }),
          cancelled_at: ts(),
          pending_plan_id: uuid({ ref: 'plans' }),
          created_at: createdAt,
          updated_at: updatedAt,
        },
        {
          checks: [
            ['status', ['trialing', 'active', 'past_due', 'expired', 'cancelled']],
            ['billing_cycle', ['monthly', 'yearly']],
          ],
          uniques: [['organization_id', 'id']],
        },
      );
      await h.index(
        qi,
        tx,
        'organization_subscriptions',
        'org_one_live_subscription',
        ['organization_id'],
        {
          unique: true,
          where: { status: { [Op.in]: ['trialing', 'active', 'past_due'] } },
        },
      );
      await h.index(qi, tx, 'organization_subscriptions', 'org_subs_period_idx', [
        'status',
        'current_period_end',
      ]);
      await h.addUpdatedAtTrigger(qi, 'organization_subscriptions', tx);

      await pg.enableRls(qi, tx, 'organization_subscriptions');
      await pg.createPolicy(qi, tx, 'organization_subscriptions', 'sub_sel', {
        command: 'SELECT',
        using: own,
      });
      await pg.createPolicy(qi, tx, 'organization_subscriptions', 'sub_ins', {
        command: 'INSERT',
        check: `${own} AND status = 'trialing'`,
      });
      await pg.createPolicy(qi, tx, 'organization_subscriptions', 'sub_upd', {
        command: 'UPDATE',
        using: own,
        check: own,
      });

      await pg.revoke(qi, tx, 'ALL', 'organization_subscriptions', 'hms_app');
      await pg.grant(qi, tx, 'SELECT, INSERT', 'organization_subscriptions', 'hms_app');
      await pg.grant(
        qi,
        tx,
        'UPDATE (cancel_at_period_end, cancelled_at, pending_plan_id, updated_at)',
        'organization_subscriptions',
        'hms_app',
      );
      await pg.ifRoleExists(qi, tx, 'hms_platform', [
        G('INSERT, UPDATE', 'organization_subscriptions', 'hms_platform'),
      ]);
    });
  },
  async down(qi) {
    await qi.dropTable('organization_subscriptions', { cascade: true });
  },
};
