'use strict';
const h = require('../migrationHelpers');
const { T, Op, uuid, str, col, softTail } = h;
module.exports = {
  async up(qi) {
    await qi.sequelize.transaction(async (tx) => {
      await h.tenantTable(
        qi,
        tx,
        'floors',
        {
          hostel_id: uuid({ required: true }),
          building_id: uuid({ required: true }),
          floor_no: col(T.SMALLINT, { required: true }),
          name: str(100, { required: true }),
          status: str(10, { required: true, default: 'active' }),
          ...softTail,
        },
        {
          checks: [
            { fields: ['floor_no'], where: { floor_no: { [Op.between]: [-5, 100] } } },
            ['status', ['active', 'inactive']],
          ],
          fks: [
            { fields: ['organization_id', 'hostel_id'], table: 'hostels' },
            { fields: ['organization_id', 'building_id'], table: 'buildings' },
          ],
        },
      );
      await h.index(
        qi,
        tx,
        'floors',
        'floors_no_uq',
        ['organization_id', 'building_id', 'floor_no'],
        {
          unique: true,
          where: h.live,
        },
      );
      await h.addUpdatedAtTrigger(qi, 'floors', tx);
      await h.enableTenantRls(qi, 'floors', tx);
    });
  },
  async down(qi) {
    await qi.dropTable('floors', { cascade: true });
  },
};
