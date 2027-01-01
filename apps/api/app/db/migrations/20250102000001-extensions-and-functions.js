'use strict';
const { pg, fnCreate } = require('../migrationHelpers');
// Infrastructure (no table): extensions + the shared helper functions every table migration relies on.
module.exports = {
  async up(qi) {
    await qi.sequelize.transaction(async (tx) => {
      for (const ext of ['pgcrypto', 'btree_gist', 'pg_trgm']) await pg.extension(qi, tx, ext);
      // Tenant id for RLS, set per transaction by the app (set_config('app.org_id', <id>, true)).
      // NULL when unset => policies match nothing (fail closed).
      await fnCreate(qi, tx, {
        name: 'app_org_id',
        returns: 'uuid',
        language: 'sql',
        options: 'STABLE',
        body: "SELECT NULLIF(current_setting('app.org_id', true), '')::uuid",
      });
      // app_user_id(): the authenticated user, set per transaction (needed before an organization is chosen).
      await fnCreate(qi, tx, {
        name: 'app_user_id',
        returns: 'uuid',
        language: 'sql',
        options: 'STABLE',
        body: "SELECT NULLIF(current_setting('app.user_id', true), '')::uuid",
      });
      await fnCreate(qi, tx, {
        name: 'hms_set_updated_at',
        returns: 'trigger',
        language: 'plpgsql',
        body: 'BEGIN NEW.updated_at = now(); RETURN NEW; END',
      });
      await fnCreate(qi, tx, {
        name: 'hms_prevent_mutation',
        returns: 'trigger',
        language: 'plpgsql',
        body: "BEGIN RAISE EXCEPTION '% on % is not allowed: table is append-only', TG_OP, TG_TABLE_NAME; END",
      });
    });
  },
  async down(qi) {
    await qi.sequelize.transaction(async (tx) => {
      for (const f of [
        'hms_prevent_mutation()',
        'hms_set_updated_at()',
        'app_user_id()',
        'app_org_id()',
      ])
        await pg.dropFunction(qi, tx, f);
    });
  },
};
