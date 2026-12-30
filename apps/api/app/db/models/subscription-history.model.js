const { DataTypes: T } = require('sequelize');
// Generated from the subscription_history table (see app/db/migrations). One Sequelize model per table.
module.exports = (sequelize) =>
  sequelize.define(
    'SubscriptionHistory',
    {
      id: { type: T.UUID, primaryKey: true, defaultValue: T.UUIDV4 },
      organizationId: T.UUID,
      subscriptionId: T.UUID,
      event: T.STRING(40),
      fromPlanId: T.UUID,
      toPlanId: T.UUID,
      fromStatus: T.STRING(12),
      toStatus: T.STRING(12),
      detail: T.JSONB,
      actorType: T.STRING(10),
      actorId: T.UUID,
    },
    { tableName: 'subscription_history', underscored: true, updatedAt: false },
  );
