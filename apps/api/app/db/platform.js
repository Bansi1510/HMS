// Super Admin connection: role hms_platform (BYPASSRLS, but only SELECT on most tables and write access to
// platform_* tables + organizations.status). Used ONLY by /platform routes; tenant code must never import it.
// It gets its own copy of every model, bound to this connection, so platform code also uses the ORM.
const { Sequelize } = require('sequelize');
const config = require('../../config');
const { buildModels } = require('./models');

if (!config.platformDatabaseUrl) {
  module.exports = { platformDb: null, P: null };
} else {
  const platformDb = new Sequelize(config.platformDatabaseUrl, {
    dialect: 'postgres',
    logging: false,
    dialectOptions: { ssl: { require: true, rejectUnauthorized: true }, statement_timeout: 30000 },
    pool: { max: 5, min: 0, idle: 10000, acquire: 30000 },
    define: {
      underscored: true,
      timestamps: true,
      createdAt: 'created_at',
      updatedAt: 'updated_at',
    },
  });
  module.exports = { platformDb, P: buildModels(platformDb) };
}
