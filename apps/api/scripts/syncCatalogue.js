// Idempotent: upserts the SYSTEM permission catalogue (organization_id NULL) from packages/shared.
// Runs as the OWNER role (hms_app cannot write platform rows). Sets is_enforced from the code registry.
// Re-run after every deploy / when a phase implements new modules.
require('dotenv').config();
const { Client } = require('pg');
const { GROUPS, isRegistered } = require('@hms/shared');

const title = (s) => s.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
async function sync(client) {
  let gi = 0;
  for (const g of GROUPS) {
    const { rows: [grow] } = await client.query(
      `INSERT INTO permission_groups (organization_id, code, name, icon, sort_order, is_system) VALUES (NULL,$1,$2,$3,$4,true)
       ON CONFLICT (COALESCE(organization_id,'00000000-0000-0000-0000-000000000000'::uuid), code) DO UPDATE SET name=EXCLUDED.name, icon=EXCLUDED.icon, sort_order=EXCLUDED.sort_order RETURNING id`,
      [g.code, g.name, g.icon, ++gi * 10]);
    let mi = 0;
    for (const m of g.modules) {
      const { rows: [mrow] } = await client.query(
        `INSERT INTO permission_modules (organization_id, group_id, code, name, route_path, icon, sort_order, is_system) VALUES (NULL,$1,$2,$3,$4,$5,$6,true)
         ON CONFLICT (COALESCE(organization_id,'00000000-0000-0000-0000-000000000000'::uuid), code) DO UPDATE SET group_id=EXCLUDED.group_id, name=EXCLUDED.name, route_path=EXCLUDED.route_path, icon=EXCLUDED.icon, sort_order=EXCLUDED.sort_order RETURNING id`,
        [grow.id, m.code, m.name, m.route, m.icon, ++mi * 10]);
      let ai = 0;
      for (const a of m.actions) {
        await client.query(
          `INSERT INTO permission_rights (organization_id, module_id, action, name, sort_order, is_system, is_enforced) VALUES (NULL,$1,$2,$3,$4,true,$5)
           ON CONFLICT (COALESCE(organization_id,'00000000-0000-0000-0000-000000000000'::uuid), module_id, action) DO UPDATE SET is_enforced=EXCLUDED.is_enforced, name=EXCLUDED.name`,
          [mrow.id, a, title(a), ++ai * 10, isRegistered(`${m.code}.${a}`)]);
      }
    }
  }
}
module.exports = { sync };
if (require.main === module) {
  (async () => {
    const c = new Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
    await c.connect();
    await c.query('BEGIN'); await sync(c); await c.query('COMMIT');
    const { rows } = await c.query('select (select count(*) from permission_groups where organization_id is null) g, (select count(*) from permission_modules where organization_id is null) m, (select count(*) from permission_rights where organization_id is null) r, (select count(*) from permission_rights where organization_id is null and is_enforced) e');
    console.log('catalogue synced', rows[0]);
    await c.end();
  })().catch((e) => { console.error(e.message); process.exit(1); });
}
