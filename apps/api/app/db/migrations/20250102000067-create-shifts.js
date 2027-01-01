'use strict';
const h = require('../migrationHelpers');
const { uuid, str, bool, createdBy } = h;
// Staff work shifts (e.g. Morning 06:00-14:00) per hostel.
module.exports = {
  async up(qi) {
    await qi.sequelize.transaction(async (tx) => {
      await h.tenantTable(
        qi,
        tx,
        'shifts',
        {
          hostel_id: uuid({ required: true }),
          name: str(60, { required: true }),
          start_time: h.col(h.T.TIME, { required: true }),
          end_time: h.col(h.T.TIME, { required: true }),
          is_active: bool({ required: true, default: true }),
          created_by: createdBy,
          ...h.softTail,
        },
        { fks: [{ fields: ['organization_id', 'hostel_id'], table: 'hostels' }] },
      );
      await h.index(
        qi,
        tx,
        'shifts',
        'shift_name_uq',
        ['organization_id', 'hostel_id', h.fn('lower', h.column('name'))],
        { unique: true, where: h.live },
      );
      await h.addUpdatedAtTrigger(qi, 'shifts', tx);
      await h.enableTenantRls(qi, 'shifts', tx);
    });
  },
  async down(qi) {
    await qi.dropTable('shifts', { cascade: true });
  },
};
