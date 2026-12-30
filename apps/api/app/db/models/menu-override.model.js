const { DataTypes: T } = require('sequelize');
// Generated from the menu_overrides table (see app/db/migrations). One Sequelize model per table.
module.exports = (sequelize) =>
  sequelize.define(
    'MenuOverride',
    {
      id: { type: T.UUID, primaryKey: true, defaultValue: T.UUIDV4 },
      organizationId: T.UUID,
      nodeType: T.STRING(10),
      nodeId: T.UUID,
      label: T.STRING(120),
      icon: T.STRING(60),
      sortOrder: T.INTEGER,
      isActive: T.BOOLEAN,
    },
    { tableName: 'menu_overrides', underscored: true },
  );
