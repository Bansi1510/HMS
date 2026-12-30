const { defineTenant, DataTypes: T } = require('./_define');
module.exports = (sequelize) =>
  defineTenant(
    sequelize,
    'StudentGuardian',
    'student_guardians',
    {
      studentId: T.UUID,
      guardianId: T.UUID,
      relation: T.STRING(30),
      isPrimary: T.BOOLEAN,
      isEmergency: T.BOOLEAN,
    },
    { soft: true, noUpdated: true },
  );
