const { defineTenant, DataTypes: T } = require('./_define');
module.exports = (sequelize) => defineTenant(sequelize, 'Student', 'students', {
  admissionNo: T.STRING(30), userId: T.UUID, fullName: T.STRING(150), gender: T.STRING(10), dob: T.DATEONLY, mobile: T.STRING(20), email: T.STRING(255), bloodGroup: T.STRING(5),
  address: T.TEXT, city: T.STRING(100), state: T.STRING(100), pincode: T.STRING(10), institution: T.STRING(200), course: T.STRING(150), yearOfStudy: T.SMALLINT,
  hostelId: T.UUID, photoFileId: T.UUID, joinedOn: T.DATEONLY, status: T.STRING(10), admissionId: T.UUID, createdBy: T.UUID }, { soft: true });
