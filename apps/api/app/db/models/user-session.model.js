const { DataTypes: T } = require('sequelize');
// Generated from the user_sessions table (see app/db/migrations). One Sequelize model per table.
module.exports = (sequelize) =>
  sequelize.define(
    'UserSession',
    {
      id: { type: T.UUID, primaryKey: true, defaultValue: T.UUIDV4 },
      userId: T.UUID,
      organizationId: T.UUID,
      refreshHash: T.STRING(64),
      prevRefreshHash: T.STRING(64),
      refreshExpiresAt: T.DATE,
      deviceId: T.STRING(100),
      deviceName: T.STRING(150),
      platform: T.STRING(20),
      pushToken: T.STRING(512),
      ip: T.STRING(64),
      userAgent: T.STRING(300),
      lastSeenAt: T.DATE,
      revokedAt: T.DATE,
      revokedReason: T.STRING(40),
      impersonatedBy: T.UUID,
    },
    { tableName: 'user_sessions', underscored: true },
  );
