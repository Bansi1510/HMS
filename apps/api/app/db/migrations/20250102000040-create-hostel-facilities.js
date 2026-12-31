'use strict';
const h = require('../migrationHelpers');
const { id, uuid, createdAt, orgId } = h;
module.exports = {
  async up(qi) {
    await qi.sequelize.transaction(async (tx) => {
      await h.table(
        qi,
        tx,
        'hostel_facilities',
        {
          id,
          organization_id: orgId,
          hostel_id: uuid({ required: true }),
          facility_id: uuid({ required: true }),
          created_at: createdAt,
        },
        {
          uniques: [['organization_id', 'hostel_id', 'facility_id']],
          fks: [
            { fields: ['organization_id', 'hostel_id'], table: 'hostels' },
            { fields: ['organization_id', 'facility_id'], table: 'facilities' },
          ],
        },
      );
      await h.enableTenantRls(qi, 'hostel_facilities', tx);
    });
  },
  async down(qi) {
    await qi.dropTable('hostel_facilities', { cascade: true });
  },
};
