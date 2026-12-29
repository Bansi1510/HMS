const { DataTypes } = require('sequelize');
const { sequelize } = require('../index');
const { id } = require('./_shared');

const UserRole = sequelize.define('UserRole', { id, organizationId: { type: DataTypes.UUID, allowNull: false, field: 'organization_id' }, membershipId: DataTypes.UUID, roleId: DataTypes.UUID, hostelId: DataTypes.UUID, startsAt: { type: DataTypes.DATE, defaultValue: DataTypes.NOW }, endsAt: DataTypes.DATE, assignedBy: DataTypes.UUID, assignedAt: { type: DataTypes.DATE, defaultValue: DataTypes.NOW }, revokedAt: DataTypes.DATE, revokedBy: DataTypes.UUID }, { tableName: 'user_roles', timestamps: false });

module.exports = UserRole;
