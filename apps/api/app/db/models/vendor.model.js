const { defineTenant, DataTypes: T } = require('./_define');
module.exports = (sequelize) =>
  defineTenant(
    sequelize,
    'Vendor',
    'vendors',
    {
      name: T.STRING(120),
      contactPerson: T.STRING(120),
      mobile: T.STRING(20),
      email: T.STRING(160),
      address: T.TEXT,
      gstin: T.STRING(20),
      isActive: T.BOOLEAN,
      createdBy: T.UUID,
    },
    { soft: true },
  );
