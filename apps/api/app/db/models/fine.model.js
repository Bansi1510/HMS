const { defineTenant, DataTypes: T } = require('./_define');
module.exports = (sequelize) =>
  defineTenant(sequelize, 'Fine', 'fines', {
    studentId: T.UUID,
    hostelId: T.UUID,
    amount: T.DECIMAL(12, 2),
    reason: T.STRING(300),
    status: T.STRING(10),
    invoiceId: T.UUID,
    waivedBy: T.UUID,
    waivedAt: T.DATE,
    waiveReason: T.STRING(300),
    createdBy: T.UUID,
  });
