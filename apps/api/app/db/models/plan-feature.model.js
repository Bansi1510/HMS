const { DataTypes: T } = require('sequelize');
// Generated from the plan_features table (see app/db/migrations). One Sequelize model per table.
module.exports = (sequelize) =>
  sequelize.define(
    'PlanFeature',
    {
      id: { type: T.UUID, primaryKey: true, defaultValue: T.UUIDV4 },
      planId: T.UUID,
      featureKey: T.STRING(80),
      kind: T.STRING(10),
      boolValue: T.BOOLEAN,
      intValue: T.INTEGER,
    },
    { tableName: 'plan_features', underscored: true, timestamps: false },
  );
