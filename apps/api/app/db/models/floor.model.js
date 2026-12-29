const { defineTenant, DataTypes: T } = require('./_define');
module.exports = defineTenant('Floor', 'floors', { hostelId: T.UUID, buildingId: T.UUID, floorNo: T.SMALLINT, name: T.STRING(100), status: T.STRING(10), createdBy: T.UUID }, { soft: true });
