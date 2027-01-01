const { defineTenant, DataTypes: T } = require('./_define');
module.exports = (sequelize) =>
  defineTenant(
    sequelize,
    'Asset',
    'assets',
    {
      hostelId: T.UUID,
      roomId: T.UUID,
      assignedStaffId: T.UUID,
      vendorId: T.UUID,
      assetTag: T.STRING(30),
      name: T.STRING(120),
      category: T.STRING(20),
      serialNo: T.STRING(80),
      status: T.STRING(12),
      purchaseDate: T.DATEONLY,
      purchaseCost: T.DECIMAL(12, 2),
      warrantyUntil: T.DATEONLY,
      notes: T.TEXT,
      createdBy: T.UUID,
    },
    { soft: true },
  );
