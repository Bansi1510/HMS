'use strict';
const h = require('../migrationHelpers');
const { Op, literal, uuid, str, date, createdAt, updatedAt, createdBy } = h;
const fk = (field, table) => ({ fields: ['organization_id', field], table });
module.exports = {
  async up(qi) {
    await qi.sequelize.transaction(async (tx) => {
      await h.tenantTable(
        qi,
        tx,
        'mess_subscriptions',
        {
          hostel_id: uuid({ required: true }),
          student_id: uuid({ required: true }),
          plan_id: uuid({ required: true }),
          from_date: date({ required: true }),
          to_date: date(),
          status: str(10, { required: true, default: 'active' }),
          created_by: createdBy,
          created_at: createdAt,
          updated_at: updatedAt,
        },
        {
          checks: [
            ['status', ['active', 'paused', 'ended']],
            {
              fields: ['to_date'],
              where: {
                [Op.or]: [{ to_date: null }, { to_date: { [Op.gte]: literal('from_date') } }],
              },
            },
          ],
          fks: [
            fk('hostel_id', 'hostels'),
            fk('student_id', 'students'),
            fk('plan_id', 'mess_plans'),
          ],
        },
      );
      // a student has at most one running (active or paused) subscription
      await h.index(
        qi,
        tx,
        'mess_subscriptions',
        'mess_sub_running_uq',
        ['organization_id', 'student_id'],
        {
          unique: true,
          where: { status: { [Op.in]: ['active', 'paused'] } },
        },
      );
      await h.index(qi, tx, 'mess_subscriptions', 'mess_sub_hostel_idx', [
        'organization_id',
        'hostel_id',
        'status',
      ]);
      await h.addUpdatedAtTrigger(qi, 'mess_subscriptions', tx);
      await h.enableTenantRls(qi, 'mess_subscriptions', tx);
    });
  },
  async down(qi) {
    await qi.dropTable('mess_subscriptions', { cascade: true });
  },
};
