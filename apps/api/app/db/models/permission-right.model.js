const { DataTypes } = require('sequelize');
const { id, catCols } = require('./_shared');

module.exports = (sequelize) =>
  sequelize.define(
    'PermissionRight',
    {
      id,
      moduleId: DataTypes.UUID,
      action: DataTypes.STRING(60),
      name: DataTypes.STRING(120),
      isEnforced: { type: DataTypes.BOOLEAN, defaultValue: false },
      ...catCols,
    },
    { tableName: 'permission_rights' },
  );
