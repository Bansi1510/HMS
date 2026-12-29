'use strict';
// System permission catalogue (groups > modules > rights) from packages/shared. Idempotent: safe to run on every deploy.
require('dotenv').config();
const { Client } = require('pg');
const { sync } = require('../../../scripts/syncCatalogue');

module.exports = {
  async up() {
    const c = new Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
    await c.connect();
    try { await c.query('BEGIN'); await sync(c); await c.query('COMMIT'); } catch (e) { await c.query('ROLLBACK'); throw e; } finally { await c.end(); }
  },
  async down() { /* catalogue rows are referenced by role grants; never removed by a seeder */ },
};
