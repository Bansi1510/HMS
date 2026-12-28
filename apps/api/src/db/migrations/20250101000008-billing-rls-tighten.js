'use strict';
// Tenants may READ their billing ledger rows and INSERT only the rows their own actions create.
// (The generic tenant_isolation policy let a tenant forge ledger/history rows or insert a pre-approved manual request.)
const POLICIES = [
  ['payment_transactions', "type = 'order' AND status = 'created'"],
  ['subscription_history', "actor_type = 'tenant'"],
  ['manual_payment_requests', "status = 'pending' AND reviewed_by IS NULL AND reviewed_at IS NULL"],
];
module.exports = {
  async up(qi) {
    await qi.sequelize.transaction(async (transaction) => {
      const q = (s) => qi.sequelize.query(s, { transaction });
      for (const [t, check] of POLICIES) {
        await q(`DROP POLICY IF EXISTS tenant_isolation ON ${t}`);
        await q(`DROP POLICY IF EXISTS ${t}_sel ON ${t}`); await q(`DROP POLICY IF EXISTS ${t}_ins ON ${t}`);
        await q(`CREATE POLICY ${t}_sel ON ${t} FOR SELECT USING (organization_id = app_org_id())`);
        await q(`CREATE POLICY ${t}_ins ON ${t} FOR INSERT WITH CHECK (organization_id = app_org_id() AND ${check})`);
      }
    });
  },
  async down(qi) {
    await qi.sequelize.transaction(async (transaction) => {
      const q = (s) => qi.sequelize.query(s, { transaction });
      for (const [t] of POLICIES) {
        await q(`DROP POLICY IF EXISTS ${t}_sel ON ${t}`); await q(`DROP POLICY IF EXISTS ${t}_ins ON ${t}`);
        await q(`CREATE POLICY tenant_isolation ON ${t} USING (organization_id = app_org_id()) WITH CHECK (organization_id = app_org_id())`);
      }
    });
  },
};
