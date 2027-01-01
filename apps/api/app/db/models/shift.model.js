const { defineTenant, DataTypes: T } = require('./_define');
module.exports = (sequelize) =>
  defineTenant(
    sequelize,
    'Shift',
    'shifts',
    {
      hostelId: T.UUID,
      name: T.STRING(60),
      startTime: T.TIME,
      endTime: T.TIME,
      isActive: T.BOOLEAN,
      createdBy: T.UUID,
    },
    { soft: true },
  );
