const { DataTypes } = require('sequelize');
const { id } = require('./_shared');

module.exports = (sequelize) =>
  sequelize.define(
    'Role',
    {
      id,
      organizationId: { type: DataTypes.UUID, allowNull: false, field: 'organization_id' },
      code: DataTypes.STRING(60),
      name: DataTypes.STRING(120),
      description: DataTypes.TEXT,
      isSystem: { type: DataTypes.BOOLEAN, defaultValue: false },
      isProtected: { type: DataTypes.BOOLEAN, defaultValue: false },
      grantsAll: { type: DataTypes.BOOLEAN, defaultValue: false },
      isActive: { type: DataTypes.BOOLEAN, defaultValue: true },
      clonedFromRoleId: DataTypes.UUID,
      createdBy: DataTypes.UUID,
    },
    { tableName: 'roles' },
  );
