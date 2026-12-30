// Column fragments shared by several models.
const { DataTypes } = require('sequelize');

const id = { type: DataTypes.UUID, primaryKey: true, defaultValue: DataTypes.UUIDV4 };
const orgId = { type: DataTypes.UUID, field: 'organization_id' };
const catCols = {
  organizationId: orgId,
  sortOrder: { type: DataTypes.INTEGER, defaultValue: 0 },
  isActive: { type: DataTypes.BOOLEAN, defaultValue: true },
  isSystem: { type: DataTypes.BOOLEAN, defaultValue: false },
};

module.exports = { id, orgId, catCols };
