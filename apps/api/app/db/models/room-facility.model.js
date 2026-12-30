const { defineTenant, DataTypes: T } = require('./_define');
module.exports = (sequelize) =>
  defineTenant(
    sequelize,
    'RoomFacility',
    'room_facilities',
    { roomId: T.UUID, facilityId: T.UUID },
    { noUpdated: true },
  );
