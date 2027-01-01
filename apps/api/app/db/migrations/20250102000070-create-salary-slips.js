'use strict';
const h = require('../migrationHelpers');
const { Op, uuid, str, int, num, ts, createdAt, updatedAt, createdBy } = h;
// Monthly salary slips. draft -> approved -> paid; a paid slip is never edited, only reversed (status 'reversed' + reason).
module.exports = {
  async up(qi) {
    await qi.sequelize.transaction(async (tx) => {
      await h.tenantTable(
        qi,
        tx,
        'salary_slips',
        {
          hostel_id: uuid({ required: true }),
          staff_id: uuid({ required: true }),
          period: str(7, { required: true }),
          base_salary: num(12, 2, { required: true }),
          working_days: int({ required: true }),
          present_days: num(5, 1, { required: true }),
          allowances: num(12, 2, { required: true, default: 0 }),
          deductions: num(12, 2, { required: true, default: 0 }),
          net_amount: num(12, 2, { required: true }),
          status: str(10, { required: true, default: 'draft' }),
          approved_by: createdBy,
          approved_at: ts(),
          paid_at: ts(),
          payment_mode: str(10),
          reference: str(80),
          reason: str(300),
          created_by: createdBy,
          created_at: createdAt,
          updated_at: updatedAt,
        },
        {
          checks: [
            ['status', ['draft', 'approved', 'paid', 'cancelled', 'reversed']],
            { fields: ['base_salary'], where: { base_salary: { [Op.gte]: 0 } } },
            { fields: ['allowances'], where: { allowances: { [Op.gte]: 0 } } },
            { fields: ['deductions'], where: { deductions: { [Op.gte]: 0 } } },
            { fields: ['net_amount'], where: { net_amount: { [Op.gte]: 0 } } },
            { fields: ['working_days'], where: { working_days: { [Op.gt]: 0 } } },
          ],
          fks: [
            { fields: ['organization_id', 'hostel_id'], table: 'hostels' },
            { fields: ['organization_id', 'staff_id'], table: 'staff_members' },
          ],
        },
      );
      await h.index(
        qi,
        tx,
        'salary_slips',
        'salary_slip_period_uq',
        ['organization_id', 'staff_id', 'period'],
        { unique: true, where: { status: { [Op.notIn]: ['cancelled', 'reversed'] } } },
      );
      await h.index(qi, tx, 'salary_slips', 'salary_slip_hostel_idx', [
        'organization_id',
        'hostel_id',
        h.desc('period'),
      ]);
      await h.addUpdatedAtTrigger(qi, 'salary_slips', tx);
      await h.enableTenantRls(qi, 'salary_slips', tx);
    });
  },
  async down(qi) {
    await qi.dropTable('salary_slips', { cascade: true });
  },
};
