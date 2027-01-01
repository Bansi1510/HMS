'use strict';
const h = require('../migrationHelpers');
const { uuid, str, text, ts, createdBy } = h;
// Complaints / tickets raised by or for students. open -> in_progress -> resolved -> closed (or cancelled before resolved).
module.exports = {
  async up(qi) {
    await qi.sequelize.transaction(async (tx) => {
      await h.tenantTable(
        qi,
        tx,
        'complaints',
        {
          hostel_id: uuid({ required: true }),
          student_id: uuid(),
          room_id: uuid(),
          raised_by_user_id: uuid({ ref: 'users' }),
          assigned_to_staff_id: uuid(),
          ticket_no: str(30, { required: true }),
          category: str(20, { required: true }),
          title: str(160, { required: true }),
          description: text(),
          priority: str(10, { required: true, default: 'medium' }),
          status: str(12, { required: true, default: 'open' }),
          resolution_note: text(),
          resolved_at: ts(),
          closed_at: ts(),
          cancel_reason: str(300),
          ...h.softTail,
        },
        {
          checks: [
            [
              'category',
              [
                'room',
                'mess',
                'cleanliness',
                'electrical',
                'plumbing',
                'security',
                'noise',
                'other',
              ],
            ],
            ['priority', ['low', 'medium', 'high', 'urgent']],
            ['status', ['open', 'in_progress', 'resolved', 'closed', 'cancelled']],
          ],
          fks: [
            { fields: ['organization_id', 'hostel_id'], table: 'hostels' },
            { fields: ['organization_id', 'student_id'], table: 'students' },
            { fields: ['organization_id', 'room_id'], table: 'rooms' },
            { fields: ['organization_id', 'assigned_to_staff_id'], table: 'staff_members' },
          ],
        },
      );
      await h.index(
        qi,
        tx,
        'complaints',
        'complaint_ticket_uq',
        ['organization_id', h.fn('lower', h.column('ticket_no'))],
        { unique: true, where: h.live },
      );
      await h.index(qi, tx, 'complaints', 'complaint_hostel_idx', [
        'organization_id',
        'hostel_id',
        'status',
      ]);
      await h.addUpdatedAtTrigger(qi, 'complaints', tx);
      await h.enableTenantRls(qi, 'complaints', tx);
    });
  },
  async down(qi) {
    await qi.dropTable('complaints', { cascade: true });
  },
};
