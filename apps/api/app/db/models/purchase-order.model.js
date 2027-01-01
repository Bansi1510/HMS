const { defineTenant, DataTypes: T } = require('./_define');
module.exports = (sequelize) =>
  defineTenant(
    sequelize,
    'PurchaseOrder',
    'purchase_orders',
    {
      hostelId: T.UUID,
      vendorId: T.UUID,
      poNo: T.STRING(30),
      status: T.STRING(10),
      orderDate: T.DATEONLY,
      expectedOn: T.DATEONLY,
      totalAmount: T.DECIMAL(12, 2),
      notes: T.TEXT,
      approvedBy: T.UUID,
      approvedAt: T.DATE,
      receivedOn: T.DATEONLY,
      receivedBy: T.UUID,
      cancelReason: T.STRING(300),
      createdBy: T.UUID,
    },
    { soft: true },
  );
