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
// Append-only. Tenants may read it and insert only the rows their own actions create (actor_type = 'tenant').
module.exports = {
  async up(qi) {
    await qi.sequelize.transaction(async (tx) => {
      await h.table(
        qi,
        tx,
        'subscription_history',
        {
          id,
          organization_id: orgId,
          subscription_id: uuid({ required: true }),
          event: str(40, { required: true }),
          from_plan_id: uuid(),
          to_plan_id: uuid(),
          from_status: str(12),
          to_status: str(12),
          detail: json(),
          actor_type: str(10, { required: true, default: 'system' }),
          actor_id: uuid(),
          created_at: createdAt,
        },
        {
          fks: [
            { fields: ['organization_id', 'subscription_id'], table: 'organization_subscriptions' },
          ],
        },
      );
      await h.index(qi, tx, 'subscription_history', 'sub_history_idx', [
        'organization_id',
        h.desc('created_at'),
      ]);
      await h.makeImmutable(qi, 'subscription_history', tx);

      await pg.enableRls(qi, tx, 'subscription_history');
      await pg.createPolicy(qi, tx, 'subscription_history', 'subscription_history_sel', {
        command: 'SELECT',
        using: own,
      });
      await pg.createPolicy(qi, tx, 'subscription_history', 'subscription_history_ins', {
        command: 'INSERT',
        check: `${own} AND actor_type = 'tenant'`,
      });

      await pg.revoke(qi, tx, 'ALL', 'subscription_history', 'hms_app');
      await pg.grant(qi, tx, 'SELECT, INSERT', 'subscription_history', 'hms_app');
      await pg.ifRoleExists(qi, tx, 'hms_platform', [
        G('INSERT', 'subscription_history', 'hms_platform'),
      ]);
    });
  },
  async down(qi) {
    await qi.dropTable('subscription_history', { cascade: true });
  },
};
