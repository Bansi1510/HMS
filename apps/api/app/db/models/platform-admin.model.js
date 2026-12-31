const { DataTypes: T } = require('sequelize');
// Generated from the platform_admins table (see app/db/migrations). One Sequelize model per table.
module.exports = (sequelize) =>
  sequelize.define(
    'PlatformAdmin',
    {
      id: { type: T.UUID, primaryKey: true, defaultValue: T.UUIDV4 },
      username: T.STRING(40),
      mobile: T.STRING(20),
      name: T.STRING(150),
      email: T.STRING(255),
      role: T.STRING(20),
      status: T.STRING(20),
      lastLoginAt: T.DATE,
      passwordHash: T.TEXT,
      passwordSetAt: T.DATE,
      failedLogins: T.INTEGER,
      lockedUntil: T.DATE,
    },
    { tableName: 'platform_admins', underscored: true },
  );
