// Super Admin connection: role hms_platform (BYPASSRLS, but only SELECT on most tables and write access to
// platform_* tables + organizations.status). Used ONLY by /platform routes; tenant code must never import it.
const { Sequelize } = require('sequelize');
const config = require('../../config');

if (!config.platformDatabaseUrl) {
  module.exports = { platformDb: null };
} else {
  module.exports = {
    platformDb: new Sequelize(config.platformDatabaseUrl, {
      dialect: 'postgres', logging: false,
      dialectOptions: { ssl: { require: true, rejectUnauthorized: true }, statement_timeout: 30000 },
      pool: { max: 5, min: 0, idle: 10000, acquire: 30000 },
    }),
  };
}
