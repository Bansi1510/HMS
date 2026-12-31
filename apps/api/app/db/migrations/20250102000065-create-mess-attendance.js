'use strict';
const h = require('../migrationHelpers');
const { uuid, str, date, createdAt, createdBy } = h;
// Per-meal attendance.
const fk = (field, table) => ({ fields: ['organization_id', field], table });
module.exports = {
  async up(qi) {
    await qi.sequelize.transaction(async (tx) => {
      await h.tenantTable(
        qi,
        tx,
        'mess_attendance',
        {
          hostel_id: uuid({ required: true }),
          student_id: uuid({ required: true }),
          meal_date: date({ required: true }),
          meal: str(10, { required: true }),
          marked_by: createdBy,
          created_at: createdAt,
        },
        {
          checks: [['meal', ['breakfast', 'lunch', 'snacks', 'dinner']]],
          fks: [fk('hostel_id', 'hostels'), fk('student_id', 'students')],
        },
      );
      await h.index(
        qi,
        tx,
        'mess_attendance',
        'mess_att_slot_uq',
        ['organization_id', 'student_id', 'meal_date', 'meal'],
        { unique: true },
      );
      await h.index(qi, tx, 'mess_attendance', 'mess_att_hostel_idx', [
        'organization_id',
        'hostel_id',
        h.desc('meal_date'),
      ]);
      await h.enableTenantRls(qi, 'mess_attendance', tx);
    });
  },
  async down(qi) {
    await qi.dropTable('mess_attendance', { cascade: true });
  },
};
