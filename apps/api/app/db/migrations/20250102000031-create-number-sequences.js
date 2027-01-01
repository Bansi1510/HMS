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
// Platform-wide + per-org counters, allocated only through next_sequence() (SECURITY DEFINER). Also owns that function.
module.exports = {
  async up(qi) {
    await qi.sequelize.transaction(async (tx) => {
      const schema = await pg.currentSchema(qi, tx);
      await h.table(qi, tx, 'number_sequences', {
        id,
        organization_id: uuid({ ref: 'organizations' }),
        scope: str(40, { required: true }),
        period: str(20, { required: true, default: '' }),
        next_value: col(T.BIGINT, { required: true, default: 1 }),
      });
      await h.index(
        qi,
        tx,
        'number_sequences',
        'number_sequences_uq',
        [h.coalesceZero('organization_id'), 'scope', 'period'],
        { unique: true },
      );
      await h.fnCreate(qi, tx, {
        name: 'next_sequence',
        params: 'p_org uuid, p_scope text, p_period text',
        returns: 'bigint',
        language: 'plpgsql',
        options: `SECURITY DEFINER SET search_path = ${schema}`,
        body: `DECLARE v bigint; BEGIN
          IF p_org IS NOT NULL AND p_org IS DISTINCT FROM app_org_id() AND session_user <> 'hms_platform' THEN
            RAISE EXCEPTION 'sequence for another organization'; END IF;
          INSERT INTO number_sequences (organization_id, scope, period, next_value) VALUES (p_org, p_scope, p_period, 2)
            ON CONFLICT (COALESCE(organization_id, ${pg.ZERO_UUID}), scope, period)
            DO UPDATE SET next_value = number_sequences.next_value + 1 RETURNING next_value - 1 INTO v;
          RETURN v; END`,
      });
      await pg.revoke(qi, tx, 'ALL', 'number_sequences', 'hms_app');
      await pg.grant(qi, tx, 'EXECUTE', 'FUNCTION next_sequence(uuid, text, text)', 'hms_app');
      await pg.ifRoleExists(qi, tx, 'hms_platform', [
        G('EXECUTE', 'FUNCTION next_sequence(uuid, text, text)', 'hms_platform'),
      ]);
    });
  },
  async down(qi) {
    await qi.dropTable('number_sequences', { cascade: true });
    await qi.sequelize.transaction((tx) =>
      pg.dropFunction(qi, tx, 'next_sequence(uuid, text, text)'),
    );
  },
};
