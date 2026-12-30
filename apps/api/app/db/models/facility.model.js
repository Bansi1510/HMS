const { defineTenant, DataTypes: T } = require('./_define');
module.exports = (sequelize) =>
  defineTenant(
    sequelize,
    'Facility',
    'facilities',
    {
      name: T.STRING(100),
      scope: T.STRING(10),
      icon: T.STRING(40),
      description: T.STRING(300),
      status: T.STRING(10),
      createdBy: T.UUID,
    },
    { soft: true },
  );
