const { defineTenant, DataTypes: T } = require('./_define');
module.exports = (sequelize) =>
  defineTenant(
    sequelize,
    'StaffMember',
    'staff_members',
    {
      hostelId: T.UUID,
      userId: T.UUID,
      shiftId: T.UUID,
      employeeCode: T.STRING(30),
      fullName: T.STRING(120),
      designation: T.STRING(20),
      mobile: T.STRING(20),
      email: T.STRING(160),
      joiningDate: T.DATEONLY,
      status: T.STRING(10),
      baseSalary: T.DECIMAL(12, 2),
      notes: T.TEXT,
      createdBy: T.UUID,
    },
    { soft: true },
  );
