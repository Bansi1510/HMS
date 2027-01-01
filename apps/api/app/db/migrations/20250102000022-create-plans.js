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
// Billing: plan catalogue (platform-managed). Default plans are seeded by app/db/seeders/20250101000002-default-plans.js.
module.exports = {
  async up(qi) {
    await qi.sequelize.transaction(async (tx) => {
      await h.table(
        qi,
        tx,
        'plans',
        {
          id,
          code: str(40, { required: true, unique: true }),
          name: str(100, { required: true }),
          description: text(),
          price_monthly: money({ required: true }),
          price_yearly: money({ required: true }),
          currency: chr(3, { required: true, default: 'INR' }),
          tax_percent: num(5, 2, { required: true, default: 18 }),
          trial_days: int({ required: true, default: 0 }),
          is_active: bool({ required: true, default: true }),
          is_public: bool({ required: true, default: true }),
          is_trial_default: bool({ required: true, default: false }),
          sort_order: int({ required: true, default: 0 }),
          created_at: createdAt,
          updated_at: updatedAt,
        },
        {
          checks: [
            gte0('price_monthly'),
            gte0('price_yearly'),
            gte0('trial_days'),
            { fields: ['tax_percent'], where: { tax_percent: { [Op.between]: [0, 100] } } },
          ],
        },
      );
      await h.index(qi, tx, 'plans', 'plans_one_trial_default', ['is_trial_default'], {
        unique: true,
        where: { is_trial_default: true },
      });
      await h.addUpdatedAtTrigger(qi, 'plans', tx);
      await pg.revoke(qi, tx, 'ALL', 'plans', 'hms_app');
      await pg.grant(qi, tx, 'SELECT', 'plans', 'hms_app');
      await pg.ifRoleExists(qi, tx, 'hms_platform', [
        G('INSERT, UPDATE, DELETE', 'plans', 'hms_platform'),
      ]);
    });
  },
  async down(qi) {
    await qi.dropTable('plans', { cascade: true });
  },
};
