'use strict';
const h = require('../migrationHelpers');
const {
  T,
  Op,
  id,
  uuid,
  str,
  text,
  bool,
  date,
  col,
  ts,
  createdAt,
  orgId,
  createdBy,
  softTail,
  pg,
  literal,
} = h;
// Students, guardians, admissions, documents. Rows are soft-deleted; status changes are recorded in an append-only history.
const fk = (field, table) => ({ fields: ['organization_id', field], table });
const gender = ['gender', ['male', 'female', 'other']];
const year = { fields: ['year_of_study'], where: { year_of_study: { [Op.between]: [1, 12] } } };
const small = (o) => col(T.SMALLINT, o);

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
          year_of_study: small(),
          hostel_id: uuid(),
          photo_file_id: uuid(),
          joined_on: date({ required: true, default: literal('CURRENT_DATE') }),
          status: str(10, { required: true, default: 'active' }),
          admission_id: uuid(),
          ...softTail,
        },
        {
          checks: [gender, year, ['status', ['active', 'inactive', 'blocked', 'alumni']]],
          fks: [fk('hostel_id', 'hostels'), fk('photo_file_id', 'file_assets')],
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
        { where: h.live },
      );
      await h.index(qi, tx, 'students', 'students_hostel_idx', ['organization_id', 'hostel_id'], {
        where: h.live,
      });

      await h.table(
        qi,
        tx,
        'student_status_history',
        {
          id,
          organization_id: orgId,
          student_id: uuid({ required: true }),
          from_status: str(10),
          to_status: str(10, { required: true }),
          reason: str(300),
          actor_user_id: createdBy,
          created_at: createdAt,
        },
        { fks: [fk('student_id', 'students')] },
      );
      await h.index(qi, tx, 'student_status_history', 'student_status_hist_idx', [
        'organization_id',
        'student_id',
        h.desc('created_at'),
      ]);
      await h.makeImmutable(qi, 'student_status_history', tx);

      await h.tenantTable(qi, tx, 'guardians', {
        full_name: str(150, { required: true }),
        mobile: str(20, { required: true }),
        email: str(255),
        occupation: str(100),
        address: text(),
        ...softTail,
      });
      await h.index(qi, tx, 'guardians', 'guardians_mobile_idx', ['organization_id', 'mobile'], {
        where: h.live,
      });

      await h.tenantTable(
        qi,
        tx,
        'student_guardians',
        {
          student_id: uuid({ required: true }),
          guardian_id: uuid({ required: true }),
          relation: str(30, { required: true }),
          is_primary: bool({ required: true, default: false }),
          is_emergency: bool({ required: true, default: false }),
          created_at: createdAt,
          deleted_at: ts(),
        },
        { fks: [fk('student_id', 'students'), fk('guardian_id', 'guardians')] },
      );
      await h.index(
        qi,
        tx,
        'student_guardians',
        'student_guardians_uq',
        ['organization_id', 'student_id', 'guardian_id'],
        { unique: true, where: h.live },
      );
      await h.index(
        qi,
        tx,
        'student_guardians',
        'student_guardians_primary_uq',
        ['organization_id', 'student_id'],
        { unique: true, where: { is_primary: true, deleted_at: null } },
      );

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
          year_of_study: small(),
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
            gender,
            year,
            ['status', ['submitted', 'approved', 'rejected', 'cancelled', 'admitted']],
          ],
          fks: [
            fk('hostel_id', 'hostels'),
            fk('room_type_id', 'room_types'),
            fk('student_id', 'students'),
          ],
        },
      );
      await h.index(
        qi,
        tx,
        'student_admissions',
        'admissions_no_uq',
        ['organization_id', 'application_no'],
        { unique: true },
      );
      await h.index(
        qi,
        tx,
        'student_admissions',
        'admissions_status_idx',
        ['organization_id', 'status', h.desc('created_at')],
        { where: h.live },
      );

      await h.tenantTable(
        qi,
        tx,
        'student_documents',
        {
          student_id: uuid({ required: true }),
          doc_type: str(20, { required: true }),
          file_id: uuid({ required: true }),
          status: str(10, { required: true, default: 'pending' }),
          verified_by: createdBy,
          verified_at: ts(),
          reject_reason: str(300),
          ...softTail,
        },
        {
          checks: [
            [
              'doc_type',
              [
                'photo',
                'id_proof',
                'address_proof',
                'admission_letter',
                'college_id',
                'medical',
                'other',
              ],
            ],
            ['status', ['pending', 'verified', 'rejected']],
          ],
          fks: [fk('student_id', 'students'), fk('file_id', 'file_assets')],
        },
      );
      await h.index(
        qi,
        tx,
        'student_documents',
        'student_docs_idx',
        ['organization_id', 'student_id'],
        { where: h.live },
      );

      for (const t of ['students', 'guardians', 'student_admissions', 'student_documents'])
        await h.addUpdatedAtTrigger(qi, t, tx);
      for (const t of [
        'students',
        'student_status_history',
        'guardians',
        'student_guardians',
        'student_admissions',
        'student_documents',
      ])
        await h.enableTenantRls(qi, t, tx);
    });
  },
  async down(qi) {
    for (const t of [
      'student_documents',
      'student_admissions',
      'student_guardians',
      'guardians',
      'student_status_history',
      'students',
    ])
      await qi.dropTable(t, { cascade: true });
  },
};
