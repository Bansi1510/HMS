'use strict';
const h = require('../migrationHelpers');
const { id, uuid, createdAt, orgId } = h;
module.exports = {
  async up(qi) {
    await qi.sequelize.transaction(async (tx) => {
      await h.table(
        qi,
        tx,
        'room_facilities',
        {
          id,
          organization_id: orgId,
          room_id: uuid({ required: true }),
          facility_id: uuid({ required: true }),
          created_at: createdAt,
        },
        {
          uniques: [['organization_id', 'room_id', 'facility_id']],
          fks: [
            { fields: ['organization_id', 'room_id'], table: 'rooms' },
            { fields: ['organization_id', 'facility_id'], table: 'facilities' },
          ],
        },
      );
      await h.enableTenantRls(qi, 'room_facilities', tx);
    });
  },
  async down(qi) {
    await qi.dropTable('room_facilities', { cascade: true });
  },
};
