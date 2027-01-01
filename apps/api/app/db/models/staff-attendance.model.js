const { defineTenant, DataTypes: T } = require('./_define');
module.exports = (sequelize) =>
  defineTenant(sequelize, 'StaffAttendance', 'staff_attendance', {
    hostelId: T.UUID,
    staffId: T.UUID,
    attendanceDate: T.DATEONLY,
    status: T.STRING(10),
    checkIn: T.TIME,
    checkOut: T.TIME,
    remarks: T.STRING(200),
    markedBy: T.UUID,
  });
