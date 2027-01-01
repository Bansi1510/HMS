const { defineTenant, DataTypes: T } = require('./_define');
module.exports = (sequelize) =>
  defineTenant(sequelize, 'PurchaseOrderLine', 'purchase_order_lines', {
    purchaseOrderId: T.UUID,
    itemId: T.UUID,
    quantity: T.DECIMAL(12, 3),
    unitCost: T.DECIMAL(12, 2),
    lineTotal: T.DECIMAL(12, 2),
  });
