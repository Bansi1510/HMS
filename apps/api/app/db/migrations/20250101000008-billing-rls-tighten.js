'use strict';
const { pg } = require('../migrationHelpers');
// Tenants may READ their billing ledger rows and INSERT only the rows their own actions create.
// (The generic tenant_isolation policy let a tenant forge ledger/history rows or insert a pre-approved manual request.)
const POLICIES = [
  ['payment_transactions', "type = 'order' AND status = 'created'"],
  ['subscription_history', "actor_type = 'tenant'"],
  ['manual_payment_requests', "status = 'pending' AND reviewed_by IS NULL AND reviewed_at IS NULL"],
];
module.exports = {
  async up(qi) {
    await qi.sequelize.transaction(async (tx) => {
      for (const [t, check] of POLICIES) {
        for (const name of ['tenant_isolation', `${t}_sel`, `${t}_ins`])
          await pg.dropPolicy(qi, tx, t, name);
        await pg.createPolicy(qi, tx, t, `${t}_sel`, {
          command: 'SELECT',
          using: 'organization_id = app_org_id()',
        });
        await pg.createPolicy(qi, tx, t, `${t}_ins`, {
          command: 'INSERT',
          check: `organization_id = app_org_id() AND ${check}`,
        });
      }
    });
  },
  async down(qi) {
    await qi.sequelize.transaction(async (tx) => {
      for (const [t] of POLICIES) {
        await pg.dropPolicy(qi, tx, t, `${t}_sel`);
        await pg.dropPolicy(qi, tx, t, `${t}_ins`);
        await pg.createPolicy(qi, tx, t, 'tenant_isolation', {
          using: 'organization_id = app_org_id()',
          check: 'organization_id = app_org_id()',
        });
      }
    });
  },
};
