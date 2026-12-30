const { defineTenant, DataTypes: T } = require('./_define');
module.exports = (sequelize) =>
  defineTenant(
    sequelize,
    'Hostel',
    'hostels',
    {
      branchId: T.UUID,
      code: T.STRING(30),
      name: T.STRING(150),
      type: T.STRING(10),
      address: T.TEXT,
      phone: T.STRING(20),
      email: T.STRING(255),
      status: T.STRING(10),
      createdBy: T.UUID,
    },
    { soft: true },
  );
