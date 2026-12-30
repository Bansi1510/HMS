const { DataTypes } = require('sequelize');
const { id } = require('./_shared');

module.exports = (sequelize) =>
  sequelize.define(
    'UserRole',
    {
      id,
      organizationId: { type: DataTypes.UUID, allowNull: false, field: 'organization_id' },
      membershipId: DataTypes.UUID,
      roleId: DataTypes.UUID,
      hostelId: DataTypes.UUID,
      startsAt: { type: DataTypes.DATE, defaultValue: DataTypes.NOW },
      endsAt: DataTypes.DATE,
      assignedBy: DataTypes.UUID,
      assignedAt: { type: DataTypes.DATE, defaultValue: DataTypes.NOW },
      revokedAt: DataTypes.DATE,
      revokedBy: DataTypes.UUID,
    },
    { tableName: 'user_roles', timestamps: false },
  );
