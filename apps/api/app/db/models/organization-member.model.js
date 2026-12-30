const { DataTypes } = require('sequelize');
const { id } = require('./_shared');

module.exports = (sequelize) =>
  sequelize.define(
    'OrganizationMember',
    {
      id,
      organizationId: { type: DataTypes.UUID, allowNull: false, field: 'organization_id' },
      userId: { type: DataTypes.UUID, allowNull: false, field: 'user_id' },
      memberType: { type: DataTypes.STRING(20), allowNull: false, field: 'member_type' },
      status: { type: DataTypes.STRING(20), defaultValue: 'active' },
      joinedAt: { type: DataTypes.DATE, field: 'joined_at' },
      authzVersion: { type: DataTypes.INTEGER, defaultValue: 1 },
    },
    { tableName: 'organization_members' },
  );
