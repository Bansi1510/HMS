const { DataTypes: T } = require('sequelize');
// Generated from the file_assets table (see app/db/migrations). One Sequelize model per table.
module.exports = (sequelize) =>
  sequelize.define(
    'FileAsset',
    {
      id: { type: T.UUID, primaryKey: true, defaultValue: T.UUIDV4 },
      organizationId: T.UUID,
      category: T.STRING(30),
      publicId: T.STRING(300),
      resourceType: T.STRING(10),
      deliveryType: T.STRING(15),
      format: T.STRING(20),
      bytes: T.BIGINT,
      originalFilename: T.STRING(255),
      mime: T.STRING(100),
      uploadedBy: T.UUID,
      status: T.STRING(10),
    },
    { tableName: 'file_assets', underscored: true, paranoid: true, updatedAt: false },
  );
