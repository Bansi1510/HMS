const { defineTenant, DataTypes: T } = require('./_define');
module.exports = (sequelize) =>
  defineTenant(
    sequelize,
    'FeePaymentAllocation',
    'fee_payment_allocations',
    { paymentId: T.UUID, invoiceId: T.UUID, amount: T.DECIMAL(12, 2) },
    { noUpdated: true },
  );
