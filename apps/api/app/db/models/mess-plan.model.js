const { defineTenant, DataTypes: T } = require('./_define');
module.exports = (sequelize) =>
  defineTenant(
    sequelize,
    'MessPlan',
    'mess_plans',
    {
      hostelId: T.UUID,
      name: T.STRING(80),
      description: T.STRING(200),
      hasBreakfast: T.BOOLEAN,
      hasLunch: T.BOOLEAN,
      hasSnacks: T.BOOLEAN,
      hasDinner: T.BOOLEAN,
      monthlyPrice: T.DECIMAL(12, 2),
      isActive: T.BOOLEAN,
      createdBy: T.UUID,
    },
    { soft: true },
  );
