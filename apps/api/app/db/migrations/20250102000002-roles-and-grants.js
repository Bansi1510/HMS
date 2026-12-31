'use strict';
const { pg } = require('../migrationHelpers');
// Infrastructure (no table): least-privilege access for the platform role (hms_platform, created by scripts/bootstrapDb.js).
// Runs before any table exists, so the default privilege below gives the platform role SELECT on every table created later.
// Per-table grants/revokes (hms_app, hms_platform write access) live in each table's own migration.
module.exports = {
  async up(qi) {
    await qi.sequelize.transaction(async (tx) => {
      const schema = await pg.currentSchema(qi, tx);
      await pg.ifRoleExists(qi, tx, 'hms_platform', [
        `GRANT USAGE ON SCHEMA ${schema} TO hms_platform`,
        `ALTER DEFAULT PRIVILEGES IN SCHEMA ${schema} GRANT SELECT ON TABLES TO hms_platform`,
      ]);
    });
  },
  async down(qi) {
    await qi.sequelize.transaction(async (tx) => {
      const schema = await pg.currentSchema(qi, tx);
      await pg.ifRoleExists(qi, tx, 'hms_platform', [
        `ALTER DEFAULT PRIVILEGES IN SCHEMA ${schema} REVOKE SELECT ON TABLES FROM hms_platform`,
        `REVOKE USAGE ON SCHEMA ${schema} FROM hms_platform`,
      ]);
    });
  },
};
