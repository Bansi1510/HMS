'use strict';
const h = require('../migrationHelpers');
const { Op, literal, uuid, str, date, ts, createdBy, softTail } = h;
// A student's absence request with an approval step; approved leave shows as "on leave" in the roster.
const fk = (field, table) => ({ fields: ['organization_id', field], table });
module.exports = {
  async up(qi) {
    await qi.sequelize.transaction(async (tx) => {
      await h.tenantTable(
        qi,
        tx,
        'leave_requests',
        {
          hostel_id: uuid({ required: true }),
          student_id: uuid({ required: true }),
          leave_type: str(10, { required: true }),
          from_date: date({ required: true }),
          to_date: date({ required: true }),
          reason: str(300, { required: true }),
          destination: str(200),
          status: str(10, { required: true, default: 'pending' }),
          decided_by: createdBy,
          decided_at: ts(),
          decision_note: str(300),
          ...softTail,
        },
        {
          checks: [
            ['status', ['pending', 'approved', 'rejected', 'cancelled']],
            ['leave_type', ['home', 'medical', 'emergency', 'other']],
            { fields: ['to_date'], where: { to_date: { [Op.gte]: literal('from_date') } } },
          ],
          fks: [fk('hostel_id', 'hostels'), fk('student_id', 'students')],
        },
      );
      await h.index(
        qi,
        tx,
        'leave_requests',
        'leave_student_idx',
        ['organization_id', 'student_id', 'from_date'],
        {
          where: h.live,
        },
      );
      await h.index(
        qi,
        tx,
        'leave_requests',
        'leave_hostel_idx',
        ['organization_id', 'hostel_id', 'status'],
        {
          where: h.live,
        },
      );
      await h.addUpdatedAtTrigger(qi, 'leave_requests', tx);
      await h.enableTenantRls(qi, 'leave_requests', tx);
    });
  },
  async down(qi) {
    await qi.dropTable('leave_requests', { cascade: true });
  },
};
