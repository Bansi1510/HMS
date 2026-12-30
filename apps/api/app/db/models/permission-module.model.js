const { DataTypes } = require('sequelize');
const { id, catCols } = require('./_shared');

module.exports = (sequelize) =>
  sequelize.define(
    'PermissionModule',
    {
      id,
      groupId: DataTypes.UUID,
      code: DataTypes.STRING(60),
      name: DataTypes.STRING(120),
      routePath: DataTypes.STRING(200),
      icon: DataTypes.STRING(60),
      description: DataTypes.TEXT,
      ...catCols,
    },
    { tableName: 'permission_modules' },
  );
