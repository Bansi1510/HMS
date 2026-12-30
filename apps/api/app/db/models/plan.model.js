const { DataTypes: T } = require('sequelize');
// Generated from the plans table (see app/db/migrations). One Sequelize model per table.
module.exports = (sequelize) =>
  sequelize.define(
    'Plan',
    {
      id: { type: T.UUID, primaryKey: true, defaultValue: T.UUIDV4 },
      code: T.STRING(40),
      name: T.STRING(100),
      description: T.TEXT,
      priceMonthly: T.DECIMAL(14, 2),
      priceYearly: T.DECIMAL(14, 2),
      currency: T.STRING(3),
      taxPercent: T.DECIMAL(5, 2),
      trialDays: T.INTEGER,
      isActive: T.BOOLEAN,
      isPublic: T.BOOLEAN,
      isTrialDefault: T.BOOLEAN,
      sortOrder: T.INTEGER,
    },
    { tableName: 'plans', underscored: true },
  );
