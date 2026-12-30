const { defineTenant, DataTypes: T } = require('./_define');
module.exports = (sequelize) =>
  defineTenant(
    sequelize,
    'RoomTransfer',
    'room_transfers',
    {
      studentId: T.UUID,
      fromAllocationId: T.UUID,
      toAllocationId: T.UUID,
      fromBedId: T.UUID,
      toBedId: T.UUID,
      reason: T.STRING(300),
      actorUserId: T.UUID,
    },
    { noUpdated: true },
  );
