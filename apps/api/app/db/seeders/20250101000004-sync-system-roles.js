'use strict';
// Grants newly implemented rights (e.g. dashboard.view) to the default system roles of EVERY organization.
// Add-only and idempotent: never removes a grant, safe to run on every deploy after the catalogue seeder.
require('dotenv').config();
const { connectOwner } = require('../standalone');
const { withTenant } = require('../tenant');
const { syncSystemRoles } = require('../../routes_controller/rbac/rbac.provision');

module.exports = {
  async up() {
    const { sequelize, M } = connectOwner();
    try {
      const orgs = await M.Organization.findAll({ attributes: ['id'] });
      for (const o of orgs)
        await withTenant({ organizationId: o.id }, (ctx) => syncSystemRoles(ctx));
    } finally {
      await sequelize.close();
    }
  },
  async down() {
    /* grants are never removed by a seeder */
  },
};
