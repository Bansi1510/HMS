// A standalone ORM connection for operator tasks (seeders, scripts) that must run as the OWNER role.
// Same models and naming rules as the runtime connection, different credentials.
const { Sequelize } = require('sequelize');
const { buildModels } = require('./models');

function connectOwner(url = process.env.MIGRATION_DATABASE_URL) {
  if (!url) throw new Error('MIGRATION_DATABASE_URL is not set');
  const sequelize = new Sequelize(url, {
    dialect: 'postgres',
    logging: false,
    dialectOptions: { ssl: { require: true, rejectUnauthorized: true } },
    define: {
      underscored: true,
      timestamps: true,
      createdAt: 'created_at',
      updatedAt: 'updated_at',
    },
  });
  return { sequelize, M: buildModels(sequelize) };
}
module.exports = { connectOwner };
