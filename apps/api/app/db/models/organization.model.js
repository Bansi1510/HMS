const { DataTypes } = require('sequelize');
const { id } = require('./_shared');

module.exports = (sequelize) =>
  sequelize.define(
    'Organization',
    {
      id,
      name: { type: DataTypes.STRING(200), allowNull: false },
      slug: { type: DataTypes.STRING(80), allowNull: false },
      status: { type: DataTypes.STRING(20), defaultValue: 'pending' },
      ownerUserId: { type: DataTypes.UUID, field: 'owner_user_id' },
      timezone: DataTypes.STRING(60),
      currency: DataTypes.CHAR(3),
      settings: DataTypes.JSONB,
      email: DataTypes.STRING(255),
      phone: DataTypes.STRING(20),
      address: DataTypes.TEXT,
      city: DataTypes.STRING(100),
      state: DataTypes.STRING(100),
      pincode: DataTypes.STRING(10),
      authzVersion: { type: DataTypes.INTEGER, defaultValue: 1, field: 'authz_version' },
    },
    { tableName: 'organizations', paranoid: true, deletedAt: 'deleted_at' },
  );
