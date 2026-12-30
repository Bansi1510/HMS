const { defineTenant, DataTypes: T } = require('./_define');
module.exports = (sequelize) =>
  defineTenant(
    sequelize,
    'Room',
    'rooms',
    {
      hostelId: T.UUID,
      buildingId: T.UUID,
      floorId: T.UUID,
      roomTypeId: T.UUID,
      roomNo: T.STRING(30),
      capacity: T.SMALLINT,
      status: T.STRING(12),
      notes: T.STRING(300),
      createdBy: T.UUID,
    },
    { soft: true },
  );
