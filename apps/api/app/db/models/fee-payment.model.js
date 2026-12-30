const { defineTenant, DataTypes: T } = require('./_define');
module.exports = (sequelize) =>
  defineTenant(
    sequelize,
    'FeePayment',
    'fee_payments',
    {
      receiptNo: T.STRING(30),
      studentId: T.UUID,
      hostelId: T.UUID,
      kind: T.STRING(10),
      amount: T.DECIMAL(12, 2),
      mode: T.STRING(10),
      reference: T.STRING(100),
      note: T.STRING(300),
      refundOfId: T.UUID,
      actorUserId: T.UUID,
    },
    { noUpdated: true },
  );
