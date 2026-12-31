// Sets the username + password of an existing System Admin (platform admin). Operator-only, run with DB access.
// Usage: node scripts/setPlatformCredentials.js +919999999999 <username> <password>
require('dotenv').config();
const { Client } = require('pg');
const pw = require('../utils/lib/password');
(async () => {
  const [mobile, username, password] = process.argv.slice(2);
  if (!/^\+[1-9]\d{9,14}$/.test(mobile || '') || !/^[a-z][a-z0-9._-]{2,39}$/.test(username || '') || !pw.strong(password)) {
    console.error('Usage: node scripts/setPlatformCredentials.js +E164Mobile <username a-z0-9._-> <password: 12+ chars, upper, lower, digit>');
    process.exit(1);
  }
  const c = new Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
  await c.connect();
  const r = await c.query(
    `UPDATE platform_admins SET username=$2, password_hash=$3, password_set_at=now(), failed_logins=0, locked_until=NULL, status='active' WHERE mobile=$1`,
    [mobile, username, pw.hash(password)],
  );
  await c.end();
  if (!r.rowCount) throw new Error('No platform admin with that mobile; create one with createPlatformAdmin.js first');
  console.log(`System admin credentials set for ${username}`);
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
