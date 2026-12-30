'use strict';
// System permission catalogue (groups > modules > rights) from packages/shared. Idempotent: safe to run on every deploy.
require('dotenv').config();
const { connectOwner } = require('../standalone');
const { sync } = require('../../../scripts/syncCatalogue');

module.exports = {
  async up() {
    const { sequelize, M } = connectOwner();
    try {
      await sequelize.transaction((t) => sync(M, t));
    } finally {
      await sequelize.close();
    }
  },
  async down() {
    /* catalogue rows are referenced by role grants; never removed by a seeder */
  },
};
