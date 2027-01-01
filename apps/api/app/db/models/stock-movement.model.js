const { defineTenant, DataTypes: T } = require('./_define');
module.exports = (sequelize) =>
  defineTenant(
    sequelize,
    'StockMovement',
    'stock_movements',
    {
      hostelId: T.UUID,
      itemId: T.UUID,
      type: T.STRING(10),
      quantity: T.DECIMAL(12, 3),
      balanceAfter: T.DECIMAL(12, 3),
      unitCost: T.DECIMAL(12, 2),
      reference: T.STRING(80),
      reason: T.STRING(300),
      movedOn: T.DATEONLY,
      purchaseOrderId: T.UUID,
      reversesMovementId: T.UUID,
      createdBy: T.UUID,
    },
    { noUpdated: true },
  );
