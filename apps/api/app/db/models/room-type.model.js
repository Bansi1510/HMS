const { defineTenant, DataTypes: T } = require('./_define');
module.exports = (sequelize) =>
  defineTenant(
    sequelize,
    'RoomType',
    'room_types',
    {
      name: T.STRING(100),
      capacity: T.SMALLINT,
      baseRent: T.DECIMAL(12, 2),
      description: T.STRING(300),
      status: T.STRING(10),
      createdBy: T.UUID,
    },
    { soft: true },
  );
