const { DataTypes: T } = require('sequelize');
// Generated from the manual_payment_requests table (see app/db/migrations). One Sequelize model per table.
module.exports = (sequelize) =>
  sequelize.define(
    'ManualPaymentRequest',
    {
      id: { type: T.UUID, primaryKey: true, defaultValue: T.UUIDV4 },
      organizationId: T.UUID,
      paymentId: T.UUID,
      invoiceId: T.UUID,
      reference: T.STRING(100),
      amount: T.DECIMAL(14, 2),
      paidOn: T.DATEONLY,
      proofFileId: T.UUID,
      note: T.STRING(300),
      status: T.STRING(10),
      reviewedBy: T.UUID,
      reviewedAt: T.DATE,
      reviewNote: T.STRING(300),
      createdBy: T.UUID,
    },
    { tableName: 'manual_payment_requests', underscored: true },
  );
