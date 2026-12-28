// Shared helpers so every tenant table gets identical protections.
/** Enable + force RLS and install the tenant policy on a table that has organization_id. */
async function enableTenantRls(qi, table, tx) {
  const q = (sql) => qi.sequelize.query(sql, { transaction: tx });
  await q(`ALTER TABLE "${table}" ENABLE ROW LEVEL SECURITY`);
  await q(`ALTER TABLE "${table}" FORCE ROW LEVEL SECURITY`);
  await q(`DROP POLICY IF EXISTS tenant_isolation ON "${table}"`);
  await q(
    `CREATE POLICY tenant_isolation ON "${table}" ` +
      `USING (organization_id = app_org_id()) WITH CHECK (organization_id = app_org_id())`,
  );
}
/** Standard updated_at trigger. */
async function addUpdatedAtTrigger(qi, table, tx) {
  await qi.sequelize.query(
    `CREATE TRIGGER trg_${table}_updated_at BEFORE UPDATE ON "${table}" ` +
      `FOR EACH ROW EXECUTE FUNCTION hms_set_updated_at()`,
    { transaction: tx },
  );
}
/** Block UPDATE/DELETE (append-only tables: ledger, audit). */
async function makeImmutable(qi, table, tx) {
  await qi.sequelize.query(
    `CREATE TRIGGER trg_${table}_immutable BEFORE UPDATE OR DELETE ON "${table}" ` +
      `FOR EACH ROW EXECUTE FUNCTION hms_prevent_mutation()`,
    { transaction: tx },
  );
}
module.exports = { enableTenantRls, addUpdatedAtTrigger, makeImmutable };
