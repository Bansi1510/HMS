'use strict';
const h = require('../migrationHelpers');
const { uuid, str, createdAt, createdBy } = h;
// Append-only life of an asset: registered, status changes, moves between rooms, notes.
module.exports = {
  async up(qi) {
    await qi.sequelize.transaction(async (tx) => {
      await h.tenantTable(
        qi,
        tx,
        'asset_history',
        {
          asset_id: uuid({ required: true }),
          event: str(16, { required: true }),
          from_status: str(12),
          to_status: str(12),
          room_id: uuid(),
          note: str(300),
          created_by: createdBy,
          created_at: createdAt,
        },
        {
          checks: [['event', ['registered', 'status', 'moved', 'assigned', 'note']]],
          fks: [{ fields: ['organization_id', 'asset_id'], table: 'assets' }],
        },
      );
      await h.index(qi, tx, 'asset_history', 'asset_history_idx', [
        'organization_id',
        'asset_id',
        h.desc('created_at'),
      ]);
      await h.makeImmutable(qi, 'asset_history', tx);
      await h.enableTenantRls(qi, 'asset_history', tx);
    });
  },
  async down(qi) {
    await qi.dropTable('asset_history', { cascade: true });
  },
};
