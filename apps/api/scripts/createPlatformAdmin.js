// Creates (or re-enables) a Super Admin. Run by an operator with DB access; there is NO public sign-up.
// Usage: node scripts/createPlatformAdmin.js +919999999999 "Full Name" [super_admin|support]
require('dotenv').config();
const { Client } = require('pg');
(async () => {
  const [mobile, name, role = 'super_admin'] = process.argv.slice(2);
  if (
    !/^\+[1-9]\d{9,14}$/.test(mobile || '') ||
    !name ||
    !['super_admin', 'support'].includes(role)
  ) {
    console.error(
      'Usage: node scripts/createPlatformAdmin.js +E164Mobile "Name" [super_admin|support]',
    );
    process.exit(1);
  }
  const c = new Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
  await c.connect();
  await c.query(
    `INSERT INTO platform_admins (mobile, name, role) VALUES ($1,$2,$3)
    ON CONFLICT (mobile) DO UPDATE SET name=EXCLUDED.name, role=EXCLUDED.role, status='active'`,
    [mobile, name, role],
  );
  await c.end();
  console.log(`Platform admin ready: ${name} (${role})`);
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
