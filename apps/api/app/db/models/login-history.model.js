const { DataTypes: T } = require('sequelize');
// Generated from the login_history table (see app/db/migrations). One Sequelize model per table.
module.exports = (sequelize) =>
  sequelize.define(
    'LoginHistory',
    {
      id: { type: T.UUID, primaryKey: true, defaultValue: T.UUIDV4 },
      userId: T.UUID,
      mobileMasked: T.STRING(20),
      event: T.STRING(30),
      success: T.BOOLEAN,
      reason: T.STRING(60),
      ip: T.STRING(64),
      userAgent: T.STRING(300),
    },
    { tableName: 'login_history', underscored: true, updatedAt: false },
  );
