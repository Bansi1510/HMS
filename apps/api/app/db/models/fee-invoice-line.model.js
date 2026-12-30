const { defineTenant, DataTypes: T } = require('./_define');
module.exports = (sequelize) =>
  defineTenant(
    sequelize,
    'FeeInvoiceLine',
    'fee_invoice_lines',
    {
      invoiceId: T.UUID,
      categoryId: T.UUID,
      description: T.STRING(200),
      amount: T.DECIMAL(12, 2),
      fineId: T.UUID,
    },
    { noUpdated: true },
  );
