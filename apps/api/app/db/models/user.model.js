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
      username: DataTypes.STRING(40),
      passwordHash: { type: DataTypes.TEXT, field: 'password_hash' },
      passwordSetAt: { type: DataTypes.DATE, field: 'password_set_at' },
      mustChangePassword: {
        type: DataTypes.BOOLEAN,
        defaultValue: false,
        field: 'must_change_password',
      },
      failedLogins: { type: DataTypes.INTEGER, defaultValue: 0, field: 'failed_logins' },
      lockedUntil: { type: DataTypes.DATE, field: 'locked_until' },
      lastLoginAt: { type: DataTypes.DATE, field: 'last_login_at' },
    },
    { tableName: 'users', paranoid: true, deletedAt: 'deleted_at' },
  );
