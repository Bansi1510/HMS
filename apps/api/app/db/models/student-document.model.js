const { defineTenant, DataTypes: T } = require('./_define');
module.exports = (sequelize) =>
  defineTenant(
    sequelize,
    'StudentDocument',
    'student_documents',
    {
      studentId: T.UUID,
      docType: T.STRING(20),
      fileId: T.UUID,
      status: T.STRING(10),
      verifiedBy: T.UUID,
      verifiedAt: T.DATE,
      rejectReason: T.STRING(300),
      createdBy: T.UUID,
    },
    { soft: true },
  );
