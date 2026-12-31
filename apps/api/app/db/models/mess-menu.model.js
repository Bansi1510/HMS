const { defineTenant, DataTypes: T } = require('./_define');
module.exports = (sequelize) =>
  defineTenant(sequelize, 'MessMenu', 'mess_menus', {
    hostelId: T.UUID,
    dayOfWeek: T.INTEGER,
    meal: T.STRING(10),
    items: T.STRING(300),
    updatedBy: T.UUID,
  });
