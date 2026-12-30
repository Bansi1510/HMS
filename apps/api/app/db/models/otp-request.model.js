const { DataTypes: T } = require('sequelize');
// Generated from the otp_requests table (see app/db/migrations). One Sequelize model per table.
module.exports = (sequelize) =>
  sequelize.define(
    'OtpRequest',
    {
      id: { type: T.UUID, primaryKey: true, defaultValue: T.UUIDV4 },
      mobile: T.STRING(20),
      purpose: T.STRING(30),
      otpHash: T.STRING(64),
      attempts: T.SMALLINT,
      maxAttempts: T.SMALLINT,
      expiresAt: T.DATE,
      consumedAt: T.DATE,
      invalidatedAt: T.DATE,
      ip: T.STRING(64),
    },
    { tableName: 'otp_requests', underscored: true, updatedAt: false },
  );
