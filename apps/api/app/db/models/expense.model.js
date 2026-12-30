const { defineTenant, DataTypes: T } = require('./_define');
module.exports = (sequelize) =>
  defineTenant(
    sequelize,
    'Expense',
    'expenses',
    {
      hostelId: T.UUID,
      category: T.STRING(60),
      title: T.STRING(150),
      vendor: T.STRING(150),
      amount: T.DECIMAL(12, 2),
      expenseDate: T.DATEONLY,
      status: T.STRING(10),
      decidedBy: T.UUID,
      decidedAt: T.DATE,
      decisionNote: T.STRING(300),
      createdBy: T.UUID,
    },
    { soft: true },
  );
