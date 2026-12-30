const { defineTenant, DataTypes: T } = require('./_define');
module.exports = (sequelize) =>
  defineTenant(
    sequelize,
    'HostelFacility',
    'hostel_facilities',
    { hostelId: T.UUID, facilityId: T.UUID },
    { noUpdated: true },
  );
