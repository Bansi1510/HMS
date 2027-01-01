'use strict';
const h = require('../migrationHelpers');
const { Op, uuid, str, text, date, num, createdBy } = h;
// Hostel staff (wardens, cooks, guards...). Optionally linked to a login user; base salary feeds payroll.
module.exports = {
  async up(qi) {
    await qi.sequelize.transaction(async (tx) => {
      await h.tenantTable(
        qi,
        tx,
        'staff_members',
        {
          hostel_id: uuid({ required: true }),
          user_id: uuid({ ref: 'users' }),
          shift_id: uuid(),
          employee_code: str(30, { required: true }),
          full_name: str(120, { required: true }),
          designation: str(20, { required: true }),
          mobile: str(20),
          email: str(160),
          joining_date: date({ required: true }),
          status: str(10, { required: true, default: 'active' }),
          base_salary: num(12, 2, { required: true, default: 0 }),
          notes: text(),
          created_by: createdBy,
          ...h.softTail,
        },
        {
          checks: [
            ['status', ['active', 'inactive', 'left']],
            [
              'designation',
              ['warden', 'cook', 'security', 'cleaner', 'accountant', 'maintenance', 'other'],
            ],
            { fields: ['base_salary'], where: { base_salary: { [Op.gte]: 0 } } },
          ],
          fks: [
            { fields: ['organization_id', 'hostel_id'], table: 'hostels' },
            { fields: ['organization_id', 'shift_id'], table: 'shifts' },
          ],
        },
      );
      await h.index(
        qi,
        tx,
        'staff_members',
        'staff_code_uq',
        ['organization_id', h.fn('lower', h.column('employee_code'))],
        { unique: true, where: h.live },
      );
      await h.index(qi, tx, 'staff_members', 'staff_hostel_idx', ['organization_id', 'hostel_id']);
      await h.addUpdatedAtTrigger(qi, 'staff_members', tx);
      await h.enableTenantRls(qi, 'staff_members', tx);
    });
  },
  async down(qi) {
    await qi.dropTable('staff_members', { cascade: true });
  },
};
