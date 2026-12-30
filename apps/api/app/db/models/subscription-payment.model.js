const { DataTypes: T } = require('sequelize');
// Generated from the subscription_payments table (see app/db/migrations). One Sequelize model per table.
module.exports = (sequelize) =>
  sequelize.define(
    'SubscriptionPayment',
    {
      id: { type: T.UUID, primaryKey: true, defaultValue: T.UUIDV4 },
      organizationId: T.UUID,
      invoiceId: T.UUID,
      method: T.STRING(10),
      amount: T.DECIMAL(14, 2),
      currency: T.STRING(3),
      status: T.STRING(20),
      razorpayOrderId: T.STRING(60),
      razorpayPaymentId: T.STRING(60),
      failureReason: T.STRING(200),
      createdBy: T.UUID,
      paidAt: T.DATE,
    },
    { tableName: 'subscription_payments', underscored: true },
  );
