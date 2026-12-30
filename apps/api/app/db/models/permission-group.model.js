const { DataTypes } = require('sequelize');
const { id, catCols } = require('./_shared');

module.exports = (sequelize) =>
  sequelize.define(
    'PermissionGroup',
    {
      id,
      code: DataTypes.STRING(60),
      name: DataTypes.STRING(120),
      icon: DataTypes.STRING(60),
      description: DataTypes.TEXT,
      ...catCols,
    },
    { tableName: 'permission_groups' },
  );
