const { defineTenant, DataTypes: T } = require('./_define');
module.exports = defineTenant('Bed', 'beds', { hostelId: T.UUID, roomId: T.UUID, bedNo: T.STRING(20), status: T.STRING(12), createdBy: T.UUID }, { soft: true });
