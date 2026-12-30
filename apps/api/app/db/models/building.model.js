const { defineTenant, DataTypes: T } = require('./_define');
module.exports = (sequelize) =>
  defineTenant(
    sequelize,
    'Building',
    'buildings',
    {
      hostelId: T.UUID,
      code: T.STRING(30),
      name: T.STRING(150),
      status: T.STRING(10),
      createdBy: T.UUID,
    },
    { soft: true },
  );
