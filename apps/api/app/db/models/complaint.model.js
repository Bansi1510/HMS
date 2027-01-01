const { defineTenant, DataTypes: T } = require('./_define');
module.exports = (sequelize) =>
  defineTenant(
    sequelize,
    'Complaint',
    'complaints',
    {
      hostelId: T.UUID,
      studentId: T.UUID,
      roomId: T.UUID,
      raisedByUserId: T.UUID,
      assignedToStaffId: T.UUID,
      ticketNo: T.STRING(30),
      category: T.STRING(20),
      title: T.STRING(160),
      description: T.TEXT,
      priority: T.STRING(10),
      status: T.STRING(12),
      resolutionNote: T.TEXT,
      resolvedAt: T.DATE,
      closedAt: T.DATE,
      cancelReason: T.STRING(300),
      createdBy: T.UUID,
    },
    { soft: true },
  );
