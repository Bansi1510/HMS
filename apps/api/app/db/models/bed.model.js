const { defineTenant, DataTypes: T } = require('./_define');
module.exports = (sequelize) =>
  defineTenant(
    sequelize,
    'Bed',
    'beds',
    {
      hostelId: T.UUID,
      roomId: T.UUID,
      bedNo: T.STRING(20),
      status: T.STRING(12),
      createdBy: T.UUID,
    },
    { soft: true },
  );
