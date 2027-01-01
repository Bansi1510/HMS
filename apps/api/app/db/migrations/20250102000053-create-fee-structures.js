'use strict';
const h = require('../migrationHelpers');
const { Op, uuid, str, num, softTail } = h;
// A charge that applies to students allocated in a hostel (and optionally a room type).
// hostel_id NULL = every hostel, room_type_id NULL = every room type.
const fk = (field, table) => ({ fields: ['organization_id', field], table });
module.exports = {
  async up(qi) {
    await qi.sequelize.transaction(async (tx) => {
      await h.tenantTable(
        qi,
        tx,
        'fee_structures',
        {
          category_id: uuid({ required: true }),
          hostel_id: uuid(),
          room_type_id: uuid(),
          amount: num(12, 2, { required: true }),
          frequency: str(10, { required: true, default: 'monthly' }),
          status: str(10, { required: true, default: 'active' }),
          ...softTail,
        },
        {
          checks: [
            { fields: ['amount'], where: { amount: { [Op.gte]: 0 } } },
            ['frequency', ['monthly', 'one_time']],
            ['status', ['active', 'inactive']],
          ],
          fks: [
            fk('category_id', 'fee_categories'),
            fk('hostel_id', 'hostels'),
            fk('room_type_id', 'room_types'),
          ],
        },
      );
      await h.index(
        qi,
        tx,
        'fee_structures',
        'fee_structures_idx',
        ['organization_id', 'hostel_id'],
        {
          where: h.live,
        },
      );
      await h.addUpdatedAtTrigger(qi, 'fee_structures', tx);
      await h.enableTenantRls(qi, 'fee_structures', tx);
    });
  },
  async down(qi) {
    await qi.dropTable('fee_structures', { cascade: true });
  },
};
