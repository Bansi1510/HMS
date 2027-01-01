'use strict';
const h = require('../migrationHelpers');
const { T, Op, uuid, str, date, col, ts, createdBy, softTail } = h;
module.exports = {
  async up(qi) {
    await qi.sequelize.transaction(async (tx) => {
      await h.tenantTable(
        qi,
        tx,
        'student_admissions',
        {
          application_no: str(30, { required: true }),
          full_name: str(150, { required: true }),
          gender: str(10, { required: true }),
          dob: date({ required: true }),
          mobile: str(20),
          email: str(255),
          institution: str(200),
          course: str(150),
          year_of_study: col(T.SMALLINT),
          guardian_name: str(150),
          guardian_mobile: str(20),
          guardian_relation: str(30),
          hostel_id: uuid(),
          room_type_id: uuid(),
          expected_join_date: date(),
          notes: str(500),
          status: str(10, { required: true, default: 'submitted' }),
          decided_by: createdBy,
          decided_at: ts(),
          decision_note: str(300),
          student_id: uuid(),
          ...softTail,
        },
        {
          checks: [
            ['gender', ['male', 'female', 'other']],
            { fields: ['year_of_study'], where: { year_of_study: { [Op.between]: [1, 12] } } },
            ['status', ['submitted', 'approved', 'rejected', 'cancelled', 'admitted']],
          ],
          fks: [
            { fields: ['organization_id', 'hostel_id'], table: 'hostels' },
            { fields: ['organization_id', 'room_type_id'], table: 'room_types' },
            { fields: ['organization_id', 'student_id'], table: 'students' },
          ],
        },
      );
      await h.index(
        qi,
        tx,
        'student_admissions',
        'admissions_no_uq',
        ['organization_id', 'application_no'],
        {
          unique: true,
        },
      );
      await h.index(
        qi,
        tx,
        'student_admissions',
        'admissions_status_idx',
        ['organization_id', 'status', h.desc('created_at')],
        { where: h.live },
      );
      await h.addUpdatedAtTrigger(qi, 'student_admissions', tx);
      await h.enableTenantRls(qi, 'student_admissions', tx);
    });
  },
  async down(qi) {
    await qi.dropTable('student_admissions', { cascade: true });
  },
};
