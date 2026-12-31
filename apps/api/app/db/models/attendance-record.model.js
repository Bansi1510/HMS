const { defineTenant, DataTypes: T } = require('./_define');
module.exports = (sequelize) =>
  defineTenant(sequelize, 'AttendanceRecord', 'attendance_records', {
    hostelId: T.UUID,
    studentId: T.UUID,
    attendanceDate: T.DATEONLY,
    status: T.STRING(10),
    note: T.STRING(200),
    markedBy: T.UUID,
  });
