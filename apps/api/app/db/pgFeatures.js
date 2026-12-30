// PostgreSQL features that Sequelize's queryInterface has no API for: extensions, functions with SQL bodies,
// row-level-security policies and privileges. This is the ONLY file in app/ that sends SQL text to the database;
// migrations call these named helpers with structured arguments.
const run = (qi, tx, sql) => qi.sequelize.query(sql, { transaction: tx });
const ZERO_UUID = "'00000000-0000-0000-0000-000000000000'::uuid";

const extension = (qi, tx, name) => run(qi, tx, `CREATE EXTENSION IF NOT EXISTS ${name}`);

/** def: { name, params = '', returns, language, body, options = '' } -> CREATE OR REPLACE FUNCTION. */
const createFunction = (qi, tx, { name, params = '', returns, language, body, options = '' }) =>
  run(
    qi,
    tx,
    `CREATE OR REPLACE FUNCTION ${name}(${params}) RETURNS ${returns} LANGUAGE ${language} ${options} AS $fn$ ${body} $fn$`,
  );
const dropFunction = (qi, tx, signature) => run(qi, tx, `DROP FUNCTION IF EXISTS ${signature}`);

/** ENABLE + FORCE row level security (the table owner is subject to policies too). */
async function enableRls(qi, tx, table) {
  await run(qi, tx, `ALTER TABLE "${table}" ENABLE ROW LEVEL SECURITY`);
  await run(qi, tx, `ALTER TABLE "${table}" FORCE ROW LEVEL SECURITY`);
}
/** command: ALL | SELECT | INSERT | UPDATE | DELETE. `using` filters existing rows, `check` validates new/changed rows. */
async function createPolicy(qi, tx, table, name, { command = 'ALL', using, check }) {
  const parts = [`CREATE POLICY ${name} ON "${table}"`];
  if (command !== 'ALL') parts.push(`FOR ${command}`);
  if (using) parts.push(`USING (${using})`);
  if (check) parts.push(`WITH CHECK (${check})`);
  await run(qi, tx, parts.join(' '));
}
const dropPolicy = (qi, tx, table, name) =>
  run(qi, tx, `DROP POLICY IF EXISTS ${name} ON "${table}"`);
/** The standard tenant policy: rows are visible/writable only inside their own organization (app.org_id, set per transaction). */
async function enableTenantRls(qi, tx, table) {
  await enableRls(qi, tx, table);
  await dropPolicy(qi, tx, table, 'tenant_isolation');
  await createPolicy(qi, tx, table, 'tenant_isolation', {
    using: 'organization_id = app_org_id()',
    check: 'organization_id = app_org_id()',
  });
}
/** The schema the migration is running in (public in every real deployment). */
const currentSchema = async (qi, tx) =>
  (await qi.sequelize.query('SELECT current_schema() AS s', { transaction: tx, plain: true })).s;
// Statement builders (strings) so several can be wrapped in one ifRoleExists() block.
const sqlGrant = (privileges, objects, role) => `GRANT ${privileges} ON ${objects} TO ${role}`;
const sqlRevoke = (privileges, objects, role) => `REVOKE ${privileges} ON ${objects} FROM ${role}`;
const grant = (qi, tx, privileges, objects, role) =>
  run(qi, tx, sqlGrant(privileges, objects, role));
const revoke = (qi, tx, privileges, objects, role) =>
  run(qi, tx, sqlRevoke(privileges, objects, role));
/** Runs the SQL statements only when the role exists (the platform role is created by scripts/bootstrapDb.js, possibly later). */
const ifRoleExists = (qi, tx, role, statements) =>
  run(
    qi,
    tx,
    `DO $$ BEGIN IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='${role}') THEN ${statements.map((x) => `${x};`).join(' ')} END IF; END $$`,
  );

module.exports = {
  ZERO_UUID,
  extension,
  createFunction,
  dropFunction,
  enableRls,
  createPolicy,
  dropPolicy,
  enableTenantRls,
  currentSchema,
  sqlGrant,
  sqlRevoke,
  grant,
  revoke,
  ifRoleExists,
};
