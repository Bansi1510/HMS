const { defineTenant, DataTypes: T } = require('./_define');
module.exports = (sequelize) =>
  defineTenant(sequelize, 'FeeInvoice', 'fee_invoices', {
    invoiceNo: T.STRING(30),
    studentId: T.UUID,
    hostelId: T.UUID,
    kind: T.STRING(10),
    period: T.STRING(7),
    dueDate: T.DATEONLY,
    total: T.DECIMAL(12, 2),
    paidAmount: T.DECIMAL(12, 2),
    status: T.STRING(10),
    cancelReason: T.STRING(300),
    createdBy: T.UUID,
  });
