const { DataTypes } = require('sequelize');
const { id } = require('./_shared');

module.exports = (sequelize) =>
  sequelize.define(
    'RolePermission',
    {
      id,
      organizationId: { type: DataTypes.UUID, allowNull: false, field: 'organization_id' },
      roleId: DataTypes.UUID,
      rightId: DataTypes.UUID,
      grantedBy: DataTypes.UUID,
      grantedAt: { type: DataTypes.DATE, defaultValue: DataTypes.NOW },
    },
    { tableName: 'role_permissions', timestamps: false },
  );
