const { DataTypes: T } = require('sequelize');
// Generated from the organization_subscriptions table (see app/db/migrations). One Sequelize model per table.
module.exports = (sequelize) =>
  sequelize.define(
    'OrganizationSubscription',
    {
      id: { type: T.UUID, primaryKey: true, defaultValue: T.UUIDV4 },
      organizationId: T.UUID,
      planId: T.UUID,
      status: T.STRING(12),
      billingCycle: T.STRING(10),
      trialEndsAt: T.DATE,
      currentPeriodStart: T.DATE,
      currentPeriodEnd: T.DATE,
      graceEndsAt: T.DATE,
      cancelAtPeriodEnd: T.BOOLEAN,
      cancelledAt: T.DATE,
      pendingPlanId: T.UUID,
    },
    { tableName: 'organization_subscriptions', underscored: true },
  );
