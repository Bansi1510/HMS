const { defineTenant, DataTypes: T } = require('./_define');
module.exports = (sequelize) =>
  defineTenant(
    sequelize,
    'InventoryItem',
    'inventory_items',
    {
      hostelId: T.UUID,
      code: T.STRING(30),
      name: T.STRING(120),
      category: T.STRING(20),
      unit: T.STRING(16),
      minStock: T.DECIMAL(12, 3),
      currentStock: T.DECIMAL(12, 3),
      unitCost: T.DECIMAL(12, 2),
      isActive: T.BOOLEAN,
      createdBy: T.UUID,
    },
    { soft: true },
  );
