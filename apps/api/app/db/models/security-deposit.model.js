const { defineTenant, DataTypes: T } = require('./_define');
module.exports = (sequelize) =>
  defineTenant(sequelize, 'SecurityDeposit', 'security_deposits', {
    studentId: T.UUID,
    allocationId: T.UUID,
    createdBy: T.UUID,
  });
