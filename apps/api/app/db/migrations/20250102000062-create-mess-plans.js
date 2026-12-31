'use strict';
const h = require('../migrationHelpers');
const { Op, uuid, str, bool, num, createdBy } = h;
// Mess plans: price per month and which meals are included.
module.exports = {
  async up(qi) {
    await qi.sequelize.transaction(async (tx) => {
      await h.tenantTable(
        qi,
        tx,
        'mess_plans',
        {
          hostel_id: uuid({ required: true }),
          name: str(80, { required: true }),
          description: str(200),
          has_breakfast: bool({ required: true, default: true }),
          has_lunch: bool({ required: true, default: true }),
          has_snacks: bool({ required: true, default: false }),
          has_dinner: bool({ required: true, default: true }),
          monthly_price: num(12, 2, { required: true }),
          is_active: bool({ required: true, default: true }),
          created_by: createdBy,
          ...h.softTail,
        },
        {
          checks: [{ fields: ['monthly_price'], where: { monthly_price: { [Op.gte]: 0 } } }],
          fks: [{ fields: ['organization_id', 'hostel_id'], table: 'hostels' }],
        },
      );
      await h.index(
        qi,
        tx,
        'mess_plans',
        'mess_plan_name_uq',
        ['organization_id', 'hostel_id', h.fn('lower', h.column('name'))],
        { unique: true, where: h.live },
      );
      await h.addUpdatedAtTrigger(qi, 'mess_plans', tx);
      await h.enableTenantRls(qi, 'mess_plans', tx);
    });
  },
  async down(qi) {
    await qi.dropTable('mess_plans', { cascade: true });
  },
};
