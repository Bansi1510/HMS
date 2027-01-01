'use strict';
// Per-insight dashboard rights (dashboard.view_*): gives the default system roles of every organization their template
// rights, then ONCE backfills the new rights onto every role that can already open the dashboard and already holds the
// right that shows that insight (so existing custom roles keep seeing what they saw). Add-only; recorded in sequelize_data,
// so it never re-adds a right an admin removes later. Run after 01-01-permissions-dashboard.
require('dotenv').config();
const { connectOwner } = require('../standalone');
const { sync } = require('../../../scripts/syncCatalogue');
const { withTenant } = require('../tenant');
const {
  syncSystemRoles,
  backfillDashboardInsights,
} = require('../../routes_controller/rbac/rbac.provision');

module.exports = {
  async up() {
    const { sequelize, M } = connectOwner();
    try {
      await sequelize.transaction((t) => sync(M, t, ['dashboard'])); // registers the new dashboard.view_* rights
      const orgs = await M.Organization.findAll({ attributes: ['id'] });
      for (const o of orgs)
        await withTenant({ organizationId: o.id }, async (ctx) => {
          await syncSystemRoles(ctx);
          await backfillDashboardInsights(ctx);
        });
    } finally {
      await sequelize.close();
    }
  },
  async down() {
    /* grants are never removed by a seeder */
  },
};
