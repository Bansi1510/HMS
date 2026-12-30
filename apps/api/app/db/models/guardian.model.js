const { defineTenant, DataTypes: T } = require('./_define');
module.exports = (sequelize) =>
  defineTenant(
    sequelize,
    'Guardian',
    'guardians',
    {
      fullName: T.STRING(150),
      mobile: T.STRING(20),
      email: T.STRING(255),
      occupation: T.STRING(100),
      address: T.TEXT,
      createdBy: T.UUID,
    },
    { soft: true },
  );
