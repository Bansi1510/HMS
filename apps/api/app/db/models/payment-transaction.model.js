const { DataTypes: T } = require('sequelize');
// Generated from the payment_transactions table (see app/db/migrations). One Sequelize model per table.
module.exports = (sequelize) =>
  sequelize.define(
    'PaymentTransaction',
    {
      id: { type: T.UUID, primaryKey: true, defaultValue: T.UUIDV4 },
      organizationId: T.UUID,
      paymentId: T.UUID,
      gateway: T.STRING(10),
      type: T.STRING(10),
      gatewayRef: T.STRING(80),
      amount: T.DECIMAL(14, 2),
      status: T.STRING(20),
      raw: T.JSONB,
    },
    { tableName: 'payment_transactions', underscored: true, updatedAt: false },
  );
