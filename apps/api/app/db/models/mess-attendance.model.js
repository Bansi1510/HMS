const { defineTenant, DataTypes: T } = require('./_define');
module.exports = (sequelize) =>
  defineTenant(
    sequelize,
    'MessAttendance',
    'mess_attendance',
    {
      hostelId: T.UUID,
      studentId: T.UUID,
      mealDate: T.DATEONLY,
      meal: T.STRING(10),
      markedBy: T.UUID,
    },
    { noUpdated: true },
  );
