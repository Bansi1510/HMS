const { defineTenant, DataTypes: T } = require('./_define');
module.exports = (sequelize) =>
  defineTenant(
    sequelize,
    'FeeCategory',
    'fee_categories',
    { name: T.STRING(100), kind: T.STRING(10), status: T.STRING(10), createdBy: T.UUID },
    { soft: true },
  );
