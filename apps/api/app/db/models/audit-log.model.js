const { DataTypes } = require('sequelize');
const { id } = require('./_shared');

module.exports = (sequelize) =>
  sequelize.define(
    'AuditLog',
    {
      id,
      organizationId: { type: DataTypes.UUID, allowNull: false, field: 'organization_id' },
      actorUserId: { type: DataTypes.UUID, field: 'actor_user_id' },
      action: { type: DataTypes.STRING(100), allowNull: false },
      entity: DataTypes.STRING(80),
      entityId: { type: DataTypes.STRING(64), field: 'entity_id' },
      diff: DataTypes.JSONB,
      ip: DataTypes.STRING(64),
      requestId: { type: DataTypes.STRING(64), field: 'request_id' },
    },
    { tableName: 'audit_logs', updatedAt: false },
  );
