const { defineTenant, DataTypes: T } = require('./_define');
module.exports = (sequelize) =>
  defineTenant(
    sequelize,
    'FeeStructure',
    'fee_structures',
    {
      categoryId: T.UUID,
      hostelId: T.UUID,
      roomTypeId: T.UUID,
      amount: T.DECIMAL(12, 2),
      frequency: T.STRING(10),
      status: T.STRING(10),
      createdBy: T.UUID,
    },
    { soft: true },
  );
