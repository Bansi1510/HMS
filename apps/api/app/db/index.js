// Runtime connection: pooled endpoint, non-owner role (RLS applies). Never sync().
const { Sequelize } = require('sequelize');
const config = require('../../config');

const sequelize = new Sequelize(config.databaseUrl, {
  dialect: 'postgres',
  logging: false,
  dialectOptions: { ssl: { require: true, rejectUnauthorized: true }, statement_timeout: 30000 },
  pool: { max: 10, min: 0, idle: 10000, acquire: 30000 },
  define: { underscored: true, timestamps: true, createdAt: 'created_at', updatedAt: 'updated_at' },
});
module.exports = { sequelize, Sequelize };
