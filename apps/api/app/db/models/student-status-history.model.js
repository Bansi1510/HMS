const { defineTenant, DataTypes: T } = require('./_define');
module.exports = (sequelize) =>
  defineTenant(
    sequelize,
    'StudentStatusHistory',
    'student_status_history',
    {
      studentId: T.UUID,
      fromStatus: T.STRING(10),
      toStatus: T.STRING(10),
      reason: T.STRING(300),
      actorUserId: T.UUID,
    },
    { noUpdated: true },
  );
