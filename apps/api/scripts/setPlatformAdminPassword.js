// Sets/rotates a platform admin's password (creates the admin first with createPlatformAdmin.js).
// Usage:  PLATFORM_ADMIN_PASSWORD='...' node scripts/setPlatformAdminPassword.js +919999999999
// The password comes from the environment so it never appears in shell history or process lists. Min 12 chars, upper+lower+digit.
require('dotenv').config();
const { Client } = require('pg');
const pw = require('../utils/lib/password');
(async () => {
  const mobile = process.argv[2];
  const password = process.env.PLATFORM_ADMIN_PASSWORD;
  if (!/^\+[1-9]\d{9,14}$/.test(mobile || '') || !pw.strong(password)) {
    console.error(
      'Usage: PLATFORM_ADMIN_PASSWORD=<12+ chars, upper+lower+digit> node scripts/setPlatformAdminPassword.js +E164Mobile',
    );
    process.exit(1);
  }
  const c = new Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
  await c.connect();
  const r = await c.query(
    'UPDATE platform_admins SET password_hash=$2, password_set_at=now(), failed_logins=0, locked_until=NULL WHERE mobile=$1',
    [mobile, pw.hash(password)],
  );
  await c.end();
  if (!r.rowCount) {
    console.error('No such platform admin. Run createPlatformAdmin.js first.');
    process.exit(1);
  }
  console.log('Password set.');
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
