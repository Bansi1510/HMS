const { DataTypes } = require('sequelize');
const { id } = require('./_shared');

module.exports = (sequelize) =>
  sequelize.define(
    'RbacAuditLog',
    {
      id,
      organizationId: { type: DataTypes.UUID, allowNull: false, field: 'organization_id' },
      actorUserId: DataTypes.UUID,
      action: DataTypes.STRING(60),
      entity: DataTypes.STRING(40),
      entityId: DataTypes.UUID,
      before: DataTypes.JSONB,
      after: DataTypes.JSONB,
    },
    { tableName: 'rbac_audit_logs', updatedAt: false },
  );
