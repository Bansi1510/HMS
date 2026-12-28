// Used only by sequelize-cli. Migrations run as the OWNER role over the direct (non-pooled) endpoint.
require('dotenv').config();
const base = {
  url: process.env.MIGRATION_DATABASE_URL,
  dialect: 'postgres',
  dialectOptions: { ssl: { require: true, rejectUnauthorized: true } },
  migrationStorageTableName: 'sequelize_meta',
  seederStorage: 'sequelize',
  seederStorageTableName: 'sequelize_data',
  logging: false,
};
module.exports = { development: base, test: base, production: base };
