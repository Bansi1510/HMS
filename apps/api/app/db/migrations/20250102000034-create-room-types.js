'use strict';
const h = require('../migrationHelpers');
const { T, Op, str, col, num, softTail } = h;
module.exports = {
  async up(qi) {
    await qi.sequelize.transaction(async (tx) => {
      await h.tenantTable(
        qi,
        tx,
        'room_types',
        {
          name: str(100, { required: true }),
          capacity: col(T.SMALLINT, { required: true }),
          base_rent: num(12, 2, { required: true, default: 0 }),
          description: str(300),
          status: str(10, { required: true, default: 'active' }),
          ...softTail,
        },
        {
          checks: [
            { fields: ['capacity'], where: { capacity: { [Op.between]: [1, 20] } } },
            { fields: ['base_rent'], where: { base_rent: { [Op.gte]: 0 } } },
            ['status', ['active', 'inactive']],
          ],
        },
      );
      await h.index(
        qi,
        tx,
        'room_types',
        'room_types_name_uq',
        ['organization_id', h.lower('name')],
        {
          unique: true,
          where: h.live,
        },
      );
      await h.addUpdatedAtTrigger(qi, 'room_types', tx);
      await h.enableTenantRls(qi, 'room_types', tx);
    });
  },
  async down(qi) {
    await qi.dropTable('room_types', { cascade: true });
  },
};
