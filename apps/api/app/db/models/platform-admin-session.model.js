const { DataTypes: T } = require('sequelize');
// Generated from the platform_admin_sessions table (see app/db/migrations). One Sequelize model per table.
module.exports = (sequelize) =>
  sequelize.define(
    'PlatformAdminSession',
    {
      id: { type: T.UUID, primaryKey: true, defaultValue: T.UUIDV4 },
      adminId: T.UUID,
      refreshHash: T.STRING(64),
      prevRefreshHash: T.STRING(64),
      refreshExpiresAt: T.DATE,
      ip: T.STRING(64),
      userAgent: T.STRING(300),
      lastSeenAt: T.DATE,
      revokedAt: T.DATE,
      revokedReason: T.STRING(40),
    },
    { tableName: 'platform_admin_sessions', underscored: true },
  );
