const { defineTenant, DataTypes: T } = require('./_define');
module.exports = (sequelize) => defineTenant(sequelize, 'StudentAdmission', 'student_admissions', {
  applicationNo: T.STRING(30), fullName: T.STRING(150), gender: T.STRING(10), dob: T.DATEONLY, mobile: T.STRING(20), email: T.STRING(255), institution: T.STRING(200), course: T.STRING(150), yearOfStudy: T.SMALLINT,
  guardianName: T.STRING(150), guardianMobile: T.STRING(20), guardianRelation: T.STRING(30), hostelId: T.UUID, roomTypeId: T.UUID, expectedJoinDate: T.DATEONLY, notes: T.STRING(500),
  status: T.STRING(10), decidedBy: T.UUID, decidedAt: T.DATE, decisionNote: T.STRING(300), studentId: T.UUID, createdBy: T.UUID }, { soft: true });
