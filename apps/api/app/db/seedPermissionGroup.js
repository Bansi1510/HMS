'use strict';
// Builds a seeder that upserts ONE permission group (its modules and rights) from packages/shared. Idempotent, add/update only:
// safe to run on a fresh or reset database, after every deploy, or after the catalogue changed.
require('dotenv').config();
const { connectOwner } = require('./standalone');
const { sync } = require('../../scripts/syncCatalogue');

module.exports = (groupCode) => ({
  async up() {
    const { sequelize, M } = connectOwner();
    try {
      await sequelize.transaction((t) => sync(M, t, [groupCode]));
    } finally {
      await sequelize.close();
    }
  },
  async down() {
    /* catalogue rows are referenced by role grants; never removed by a seeder */
  },
});
