'use strict';
const h = require('../migrationHelpers');
const { T, Op, uuid, str, col, softTail } = h;
module.exports = {
  async up(qi) {
    await qi.sequelize.transaction(async (tx) => {
      await h.tenantTable(
        qi,
        tx,
        'rooms',
        {
          hostel_id: uuid({ required: true }),
          building_id: uuid({ required: true }),
          floor_id: uuid({ required: true }),
          room_type_id: uuid({ required: true }),
          room_no: str(30, { required: true }),
          capacity: col(T.SMALLINT, { required: true }),
          status: str(12, { required: true, default: 'available' }),
          notes: str(300),
          ...softTail,
        },
        {
          checks: [
            { fields: ['capacity'], where: { capacity: { [Op.between]: [1, 20] } } },
            ['status', ['available', 'maintenance', 'inactive']],
          ],
          fks: [
            { fields: ['organization_id', 'hostel_id'], table: 'hostels' },
            { fields: ['organization_id', 'building_id'], table: 'buildings' },
            { fields: ['organization_id', 'floor_id'], table: 'floors' },
            { fields: ['organization_id', 'room_type_id'], table: 'room_types' },
          ],
        },
      );
      await h.index(
        qi,
        tx,
        'rooms',
        'rooms_no_uq',
        ['organization_id', 'hostel_id', h.lower('room_no')],
        {
          unique: true,
          where: h.live,
        },
      );
      await h.index(qi, tx, 'rooms', 'rooms_floor_idx', ['organization_id', 'floor_id'], {
        where: h.live,
      });
      await h.addUpdatedAtTrigger(qi, 'rooms', tx);
      await h.enableTenantRls(qi, 'rooms', tx);
    });
  },
  async down(qi) {
    await qi.dropTable('rooms', { cascade: true });
  },
};
