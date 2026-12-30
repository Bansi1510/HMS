// Helper for tenant tables: id + organization_id on every model; camelCase attributes map to snake_case columns (underscored).
const { DataTypes } = require('sequelize');

const base = () => ({
  id: { type: DataTypes.UUID, primaryKey: true, defaultValue: DataTypes.UUIDV4 },
  organizationId: { type: DataTypes.UUID, allowNull: false },
});
/** opts: soft (deleted_at), noUpdated (append-only tables have no updated_at) */
function defineTenant(
  sequelize,
  name,
  table,
  attrs,
  { soft = false, noUpdated = false, ...rest } = {},
) {
  return sequelize.define(
    name,
    { ...base(), ...attrs },
    {
      tableName: table,
      underscored: true,
      paranoid: soft,
      ...(noUpdated ? { updatedAt: false } : {}),
      ...rest,
    },
  );
}
module.exports = { defineTenant, DataTypes };
