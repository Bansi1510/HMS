const { DataTypes: T } = require('sequelize');
// Generated from the number_sequences table (see app/db/migrations). One Sequelize model per table.
module.exports = (sequelize) =>
  sequelize.define(
    'NumberSequence',
    {
      id: { type: T.UUID, primaryKey: true, defaultValue: T.UUIDV4 },
      organizationId: T.UUID,
      scope: T.STRING(40),
      period: T.STRING(20),
      nextValue: T.BIGINT,
    },
    { tableName: 'number_sequences', underscored: true, timestamps: false },
  );
