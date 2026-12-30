const { DataTypes: T } = require('sequelize');
// Generated from the platform_audit_logs table (see app/db/migrations). One Sequelize model per table.
module.exports = (sequelize) =>
  sequelize.define(
    'PlatformAuditLog',
    {
      id: { type: T.UUID, primaryKey: true, defaultValue: T.UUIDV4 },
      adminId: T.UUID,
      action: T.STRING(80),
      targetType: T.STRING(40),
      targetId: T.UUID,
      organizationId: T.UUID,
      detail: T.JSONB,
      ip: T.STRING(64),
      requestId: T.STRING(64),
    },
    { tableName: 'platform_audit_logs', underscored: true, updatedAt: false },
  );
