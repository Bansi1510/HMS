const { defineTenant, DataTypes: T } = require('./_define');
module.exports = (sequelize) =>
  defineTenant(
    sequelize,
    'AssetHistory',
    'asset_history',
    {
      assetId: T.UUID,
      event: T.STRING(16),
      fromStatus: T.STRING(12),
      toStatus: T.STRING(12),
      roomId: T.UUID,
      note: T.STRING(300),
      createdBy: T.UUID,
    },
    { noUpdated: true },
  );
