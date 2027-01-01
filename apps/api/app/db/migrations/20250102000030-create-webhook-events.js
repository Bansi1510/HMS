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
        'webhook_events',
        {
          id,
          provider: str(20, { required: true }),
          event_id: str(100, { required: true }),
          event_type: str(60),
          payload: json({ required: true }),
          status: str(12, { required: true, default: 'received' }),
          error: str(300),
          attempts: int({ required: true, default: 0 }),
          received_at: createdAt,
          processed_at: ts(),
        },
        {
          checks: [['status', ['received', 'processed', 'ignored', 'failed']]],
          uniques: [['provider', 'event_id']],
        },
      );
      await pg.revoke(qi, tx, 'ALL', 'webhook_events', 'hms_app');
      await pg.ifRoleExists(qi, tx, 'hms_platform', [
        G('INSERT, UPDATE', 'webhook_events', 'hms_platform'),
      ]);
    });
  },
  async down(qi) {
    await qi.dropTable('webhook_events', { cascade: true });
  },
};
