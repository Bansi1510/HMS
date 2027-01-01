'use strict';
const h = require('../migrationHelpers');
const { uuid, str, date, createdAt, updatedAt, createdBy } = h;
// One attendance mark per staff member per day (marking again updates the row).
module.exports = {
  async up(qi) {
    await qi.sequelize.transaction(async (tx) => {
      await h.tenantTable(
        qi,
        tx,
        'staff_attendance',
        {
          hostel_id: uuid({ required: true }),
          staff_id: uuid({ required: true }),
          attendance_date: date({ required: true }),
          status: str(10, { required: true }),
          check_in: h.col(h.T.TIME),
          check_out: h.col(h.T.TIME),
          remarks: str(200),
          marked_by: createdBy,
          created_at: createdAt,
          updated_at: updatedAt,
        },
        {
          checks: [['status', ['present', 'absent', 'half_day', 'leave']]],
          fks: [
            { fields: ['organization_id', 'hostel_id'], table: 'hostels' },
            { fields: ['organization_id', 'staff_id'], table: 'staff_members' },
          ],
        },
      );
      await h.index(
        qi,
        tx,
        'staff_attendance',
        'staff_att_day_uq',
        ['organization_id', 'staff_id', 'attendance_date'],
        { unique: true },
      );
      await h.index(qi, tx, 'staff_attendance', 'staff_att_hostel_idx', [
        'organization_id',
        'hostel_id',
        h.desc('attendance_date'),
      ]);
      await h.addUpdatedAtTrigger(qi, 'staff_attendance', tx);
      await h.enableTenantRls(qi, 'staff_attendance', tx);
    });
  },
  async down(qi) {
    await qi.dropTable('staff_attendance', { cascade: true });
  },
};
