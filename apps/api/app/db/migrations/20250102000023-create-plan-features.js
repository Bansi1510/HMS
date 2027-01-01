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
module.exports = {
  async up(qi) {
    await qi.sequelize.transaction(async (tx) => {
      await h.table(
        qi,
        tx,
        'plan_features',
        {
          id,
          plan_id: uuid({ required: true, ref: 'plans', onDelete: 'CASCADE' }),
          feature_key: str(80, { required: true }),
          kind: str(10, { required: true }),
          bool_value: bool(),
          int_value: int(),
        },
        {
          uniques: [['plan_id', 'feature_key']],
          checks: [
            ['kind', ['flag', 'limit']],
            {
              fields: ['int_value'],
              where: { [Op.or]: [{ int_value: null }, { int_value: { [Op.gte]: 0 } }] },
            },
            // a limit with NULL int_value = unlimited
            {
              fields: ['kind', 'bool_value'],
              where: {
                [Op.or]: [
                  { [Op.and]: [{ kind: 'flag' }, { bool_value: { [Op.ne]: null } }] },
                  { kind: 'limit' },
                ],
              },
            },
          ],
        },
      );
      await pg.revoke(qi, tx, 'ALL', 'plan_features', 'hms_app');
      await pg.grant(qi, tx, 'SELECT', 'plan_features', 'hms_app');
      await pg.ifRoleExists(qi, tx, 'hms_platform', [
        G('INSERT, UPDATE, DELETE', 'plan_features', 'hms_platform'),
      ]);
    });
  },
  async down(qi) {
    await qi.dropTable('plan_features', { cascade: true });
  },
};
