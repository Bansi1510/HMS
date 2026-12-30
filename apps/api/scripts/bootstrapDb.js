// One-time, idempotent: creates runtime role hms_app (no BYPASSRLS, not owner). Run as owner.
// Usage: HMS_APP_PASSWORD=... node scripts/bootstrapDb.js
require('dotenv').config();
const { Client } = require('pg');
(async () => {
  const pwd = process.env.HMS_APP_PASSWORD;
  if (!/^[A-Za-z0-9]{24,}$/.test(pwd || ''))
    throw new Error('HMS_APP_PASSWORD must be alphanumeric, >=24 chars');
  const c = new Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
  await c.connect();
  const { rows } = await c.query("select 1 from pg_roles where rolname='hms_app'");
  if (rows.length) await c.query(`ALTER ROLE hms_app WITH LOGIN PASSWORD '${pwd}'`);
  else await c.query(`CREATE ROLE hms_app WITH LOGIN PASSWORD '${pwd}' NOBYPASSRLS NOSUPERUSER`);
  const db = (await c.query('select current_database() d')).rows[0].d;
  await c.query(`GRANT CONNECT ON DATABASE "${db}" TO hms_app`);
  await c.query('GRANT USAGE ON SCHEMA public TO hms_app');
  await c.query(
    'ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO hms_app',
  );
  await c.query(
    'ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO hms_app',
  );
  // Platform (Super Admin) role: BYPASSRLS so it can read across tenants; privileges are limited by explicit GRANTs in migrations.
  const ppwd = process.env.HMS_PLATFORM_PASSWORD;
  if (ppwd) {
    if (!/^[A-Za-z0-9]{24,}$/.test(ppwd))
      throw new Error('HMS_PLATFORM_PASSWORD must be alphanumeric, >=24 chars');
    const has = (await c.query("select 1 from pg_roles where rolname='hms_platform'")).rows.length;
    await c.query(
      has
        ? `ALTER ROLE hms_platform WITH LOGIN PASSWORD '${ppwd}'`
        : `CREATE ROLE hms_platform WITH LOGIN PASSWORD '${ppwd}' BYPASSRLS NOSUPERUSER`,
    );
    await c.query(`GRANT CONNECT ON DATABASE "${db}" TO hms_platform`);
    console.log('hms_platform ready');
  }
  await c.end();
  console.log('hms_app ready');
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
