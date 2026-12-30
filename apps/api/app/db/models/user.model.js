const { DataTypes } = require('sequelize');
const { id } = require('./_shared');

module.exports = (sequelize) =>
  sequelize.define(
    'User',
    {
      id,
      mobile: { type: DataTypes.STRING(20), allowNull: false },
      name: DataTypes.STRING(150),
      email: DataTypes.STRING(255),
      status: { type: DataTypes.STRING(20), defaultValue: 'active' },
      authzVersion: { type: DataTypes.INTEGER, defaultValue: 1, field: 'authz_version' },
      lastLoginAt: { type: DataTypes.DATE, field: 'last_login_at' },
    },
    { tableName: 'users', paranoid: true, deletedAt: 'deleted_at' },
  );
