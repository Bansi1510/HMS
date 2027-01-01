'use strict';
// Registers org_setting.view / edit (Settings page) for the default system roles of EVERY organization (add-only, idempotent).
// The right itself is in the Settings permission group (seeder ...-17-permissions-settings).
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
