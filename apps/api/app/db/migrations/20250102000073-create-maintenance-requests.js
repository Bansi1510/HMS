'use strict';
const h = require('../migrationHelpers');
const { Op, uuid, str, text, date, num, ts, createdBy } = h;
// Repair / maintenance work orders. requested -> approved -> in_progress -> completed (or rejected / cancelled).
// A completed request is never edited again.
module.exports = {
  async up(qi) {
    await qi.sequelize.transaction(async (tx) => {
      await h.tenantTable(
        qi,
        tx,
        'maintenance_requests',
        {
          hostel_id: uuid({ required: true }),
          room_id: uuid(),
          complaint_id: uuid(),
          assigned_to_staff_id: uuid(),
          request_no: str(30, { required: true }),
          category: str(20, { required: true }),
          title: str(160, { required: true }),
          description: text(),
          priority: str(10, { required: true, default: 'medium' }),
          status: str(12, { required: true, default: 'requested' }),
          estimated_cost: num(12, 2, { required: true, default: 0 }),
          actual_cost: num(12, 2),
          vendor_name: str(120),
          scheduled_on: date(),
          completed_on: date(),
          approved_by: createdBy,
          approved_at: ts(),
          reject_reason: str(300),
          cancel_reason: str(300),
          ...h.softTail,
        },
        {
          checks: [
            [
              'category',
              ['electrical', 'plumbing', 'carpentry', 'painting', 'cleaning', 'appliance', 'other'],
            ],
            ['priority', ['low', 'medium', 'high', 'urgent']],
            [
              'status',
              ['requested', 'approved', 'in_progress', 'completed', 'rejected', 'cancelled'],
            ],
            { fields: ['estimated_cost'], where: { estimated_cost: { [Op.gte]: 0 } } },
            { fields: ['actual_cost'], where: { actual_cost: { [Op.gte]: 0 } } },
          ],
          fks: [
            { fields: ['organization_id', 'hostel_id'], table: 'hostels' },
            { fields: ['organization_id', 'room_id'], table: 'rooms' },
            { fields: ['organization_id', 'complaint_id'], table: 'complaints' },
            { fields: ['organization_id', 'assigned_to_staff_id'], table: 'staff_members' },
          ],
        },
      );
      await h.index(
        qi,
        tx,
        'maintenance_requests',
        'maint_request_no_uq',
        ['organization_id', h.fn('lower', h.column('request_no'))],
        { unique: true, where: h.live },
      );
      await h.index(qi, tx, 'maintenance_requests', 'maint_hostel_idx', [
        'organization_id',
        'hostel_id',
        'status',
      ]);
      await h.addUpdatedAtTrigger(qi, 'maintenance_requests', tx);
      await h.enableTenantRls(qi, 'maintenance_requests', tx);
    });
  },
  async down(qi) {
    await qi.dropTable('maintenance_requests', { cascade: true });
  },
};
