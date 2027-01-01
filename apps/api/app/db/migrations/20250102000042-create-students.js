'use strict';
const h = require('../migrationHelpers');
const { T, Op, uuid, str, text, date, col, softTail, literal } = h;
module.exports = {
  async up(qi) {
    await qi.sequelize.transaction(async (tx) => {
      await h.tenantTable(
        qi,
        tx,
        'students',
        {
          admission_no: str(30, { required: true }),
          user_id: uuid({ ref: 'users' }),
          full_name: str(150, { required: true }),
          gender: str(10, { required: true }),
          dob: date({ required: true }),
          mobile: str(20),
          email: str(255),
          blood_group: str(5),
          address: text(),
          city: str(100),
          state: str(100),
          pincode: str(10),
          institution: str(200),
          course: str(150),
          year_of_study: col(T.SMALLINT),
          hostel_id: uuid(),
          photo_file_id: uuid(),
          joined_on: date({ required: true, default: literal('CURRENT_DATE') }),
          status: str(10, { required: true, default: 'active' }),
          admission_id: uuid(),
          ...softTail,
        },
        {
          checks: [
            ['gender', ['male', 'female', 'other']],
            { fields: ['year_of_study'], where: { year_of_study: { [Op.between]: [1, 12] } } },
            ['status', ['active', 'inactive', 'blocked', 'alumni']],
          ],
          fks: [
            { fields: ['organization_id', 'hostel_id'], table: 'hostels' },
            { fields: ['organization_id', 'photo_file_id'], table: 'file_assets' },
          ],
        },
      );
      await h.index(qi, tx, 'students', 'students_adm_uq', ['organization_id', 'admission_no'], {
        unique: true,
      });
      await h.index(qi, tx, 'students', 'students_mobile_uq', ['organization_id', 'mobile'], {
        unique: true,
        where: { deleted_at: null, mobile: { [Op.ne]: null } },
      });
      await h.index(
        qi,
        tx,
        'students',
        'students_list_idx',
        ['organization_id', 'status', h.lower('full_name')],
        {
          where: h.live,
        },
      );
      await h.index(qi, tx, 'students', 'students_hostel_idx', ['organization_id', 'hostel_id'], {
        where: h.live,
      });
      await h.addUpdatedAtTrigger(qi, 'students', tx);
      await h.enableTenantRls(qi, 'students', tx);
    });
  },
  async down(qi) {
    await qi.dropTable('students', { cascade: true });
  },
};
