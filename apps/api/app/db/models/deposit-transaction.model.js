const { defineTenant, DataTypes: T } = require('./_define');
module.exports = (sequelize) =>
  defineTenant(
    sequelize,
    'DepositTransaction',
    'deposit_transactions',
    {
      depositId: T.UUID,
      kind: T.STRING(10),
      amount: T.DECIMAL(12, 2),
      receiptNo: T.STRING(30),
      mode: T.STRING(10),
      reference: T.STRING(100),
      note: T.STRING(300),
      actorUserId: T.UUID,
    },
    { noUpdated: true },
  );
