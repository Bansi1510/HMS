const { defineTenant, DataTypes: T } = require('./_define');
module.exports = (sequelize) =>
  defineTenant(sequelize, 'SalarySlip', 'salary_slips', {
    hostelId: T.UUID,
    staffId: T.UUID,
    period: T.STRING(7),
    baseSalary: T.DECIMAL(12, 2),
    workingDays: T.INTEGER,
    presentDays: T.DECIMAL(5, 1),
    allowances: T.DECIMAL(12, 2),
    deductions: T.DECIMAL(12, 2),
    netAmount: T.DECIMAL(12, 2),
    status: T.STRING(10),
    approvedBy: T.UUID,
    approvedAt: T.DATE,
    paidAt: T.DATE,
    paymentMode: T.STRING(10),
    reference: T.STRING(80),
    reason: T.STRING(300),
    createdBy: T.UUID,
  });
