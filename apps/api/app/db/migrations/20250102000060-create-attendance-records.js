'use strict';
const h = require('../migrationHelpers');
const { uuid, str, date, createdAt, updatedAt, createdBy } = h;
// One row per student per day (re-marking updates it, every change is audited).
const fk = (field, table) => ({ fields: ['organization_id', field], table });
module.exports = {
  async up(qi) {
    await qi.sequelize.transaction(async (tx) => {
      await h.tenantTable(
        qi,
        tx,
        'attendance_records',
        {
          hostel_id: uuid({ required: true }),
          student_id: uuid({ required: true }),
          attendance_date: date({ required: true }),
          status: str(10, { required: true }),
          note: str(200),
          marked_by: createdBy,
          created_at: createdAt,
          updated_at: updatedAt,
        },
        {
          checks: [['status', ['present', 'absent', 'late', 'leave']]],
          fks: [fk('hostel_id', 'hostels'), fk('student_id', 'students')],
        },
      );
      await h.index(
        qi,
        tx,
        'attendance_records',
        'attendance_student_day_uq',
        ['organization_id', 'student_id', 'attendance_date'],
        { unique: true },
      );
      await h.index(qi, tx, 'attendance_records', 'attendance_hostel_day_idx', [
        'organization_id',
        'hostel_id',
        h.desc('attendance_date'),
      ]);
      await h.addUpdatedAtTrigger(qi, 'attendance_records', tx);
      await h.enableTenantRls(qi, 'attendance_records', tx);
    });
  },
  async down(qi) {
    await qi.dropTable('attendance_records', { cascade: true });
  },
};
