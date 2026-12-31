const { defineTenant, DataTypes: T } = require('./_define');
module.exports = (sequelize) =>
  defineTenant(
    sequelize,
    'Visitor',
    'visitors',
    {
      hostelId: T.UUID,
      studentId: T.UUID,
      visitorName: T.STRING(120),
      phone: T.STRING(20),
      relation: T.STRING(40),
      purpose: T.STRING(200),
      idProofType: T.STRING(20),
      idProofNo: T.STRING(40),
      status: T.STRING(12),
      expectedAt: T.DATE,
      checkedInAt: T.DATE,
      checkedOutAt: T.DATE,
      decidedBy: T.UUID,
      decidedAt: T.DATE,
      decisionNote: T.STRING(300),
      createdBy: T.UUID,
    },
    { soft: true },
  );
