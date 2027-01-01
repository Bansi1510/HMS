const { defineTenant, DataTypes: T } = require('./_define');
module.exports = (sequelize) =>
  defineTenant(
    sequelize,
    'ComplaintComment',
    'complaint_comments',
    {
      complaintId: T.UUID,
      authorUserId: T.UUID,
      kind: T.STRING(10),
      body: T.TEXT,
      isInternal: T.BOOLEAN,
    },
    { noUpdated: true },
  );
