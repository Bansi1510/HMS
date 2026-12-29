const { defineTenant, DataTypes: T } = require('./_define');
module.exports = defineTenant('SecurityDeposit', 'security_deposits', { studentId: T.UUID, allocationId: T.UUID, createdBy: T.UUID });
