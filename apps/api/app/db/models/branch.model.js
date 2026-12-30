const { DataTypes: T } = require('sequelize');
// Generated from the branches table (see app/db/migrations). One Sequelize model per table.
module.exports = (sequelize) =>
  sequelize.define(
    'Branch',
    {
      id: { type: T.UUID, primaryKey: true, defaultValue: T.UUIDV4 },
      organizationId: T.UUID,
      code: T.STRING(30),
      name: T.STRING(150),
      address: T.TEXT,
      city: T.STRING(100),
      state: T.STRING(100),
      pincode: T.STRING(10),
      phone: T.STRING(20),
      email: T.STRING(255),
      status: T.STRING(20),
      createdBy: T.UUID,
    },
    { tableName: 'branches', underscored: true, paranoid: true },
  );
