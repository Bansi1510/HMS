const { DataTypes: T } = require('sequelize');
// Generated from the subscription_invoices table (see app/db/migrations). One Sequelize model per table.
module.exports = (sequelize) =>
  sequelize.define(
    'SubscriptionInvoice',
    {
      id: { type: T.UUID, primaryKey: true, defaultValue: T.UUIDV4 },
      organizationId: T.UUID,
      subscriptionId: T.UUID,
      invoiceNumber: T.STRING(40),
      planId: T.UUID,
      kind: T.STRING(10),
      billingCycle: T.STRING(10),
      periodStart: T.DATE,
      periodEnd: T.DATE,
      listPrice: T.DECIMAL(14, 2),
      creditAmount: T.DECIMAL(14, 2),
      subtotal: T.DECIMAL(14, 2),
      taxPercent: T.DECIMAL(5, 2),
      taxAmount: T.DECIMAL(14, 2),
      total: T.DECIMAL(14, 2),
      currency: T.STRING(3),
      status: T.STRING(10),
      issuedAt: T.DATE,
      dueAt: T.DATE,
      paidAt: T.DATE,
    },
    { tableName: 'subscription_invoices', underscored: true },
  );
