const { defineTenant, DataTypes: T } = require('./_define');
module.exports = (sequelize) =>
  defineTenant(sequelize, 'BedAllocation', 'bed_allocations', {
    studentId: T.UUID,
    bedId: T.UUID,
    roomId: T.UUID,
    hostelId: T.UUID,
    status: T.STRING(10),
    startDate: T.DATEONLY,
    endDate: T.DATEONLY,
    checkInAt: T.DATE,
    checkOutAt: T.DATE,
    rent: T.DECIMAL(12, 2),
    note: T.STRING(300),
    endReason: T.STRING(300),
    transferredFromId: T.UUID,
    createdBy: T.UUID,
  });
