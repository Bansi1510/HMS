const { defineTenant, DataTypes: T } = require('./_define');
module.exports = (sequelize) =>
  defineTenant(
    sequelize,
    'LeaveRequest',
    'leave_requests',
    {
      hostelId: T.UUID,
      studentId: T.UUID,
      leaveType: T.STRING(10),
      fromDate: T.DATEONLY,
      toDate: T.DATEONLY,
      reason: T.STRING(300),
      destination: T.STRING(200),
      status: T.STRING(10),
      decidedBy: T.UUID,
      decidedAt: T.DATE,
      decisionNote: T.STRING(300),
      createdBy: T.UUID,
    },
    { soft: true },
  );
