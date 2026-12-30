const { DataTypes: T } = require('sequelize');
// Generated from the webhook_events table (see app/db/migrations). One Sequelize model per table.
module.exports = (sequelize) =>
  sequelize.define(
    'WebhookEvent',
    {
      id: { type: T.UUID, primaryKey: true, defaultValue: T.UUIDV4 },
      provider: T.STRING(20),
      eventId: T.STRING(100),
      eventType: T.STRING(60),
      payload: T.JSONB,
      status: T.STRING(12),
      error: T.STRING(300),
      attempts: T.INTEGER,
      receivedAt: T.DATE,
      processedAt: T.DATE,
    },
    { tableName: 'webhook_events', underscored: true, timestamps: false },
  );
