'use strict';
const { enableTenantRls, addUpdatedAtTrigger, makeImmutable } = require('../migrationHelpers');
// Students, guardians, admissions, documents. Rows are soft-deleted; status changes are recorded in an append-only history.
module.exports = {
  async up(qi) {
    await qi.sequelize.transaction(async (tx) => {
      const q = (s) => qi.sequelize.query(s, { transaction: tx });
      const base = 'id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization_id uuid NOT NULL REFERENCES organizations(id)';
      const tail = 'created_by uuid REFERENCES users(id), created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), deleted_at timestamptz, UNIQUE (organization_id, id)';

      await q(`CREATE TABLE students (${base}, admission_no varchar(30) NOT NULL, user_id uuid REFERENCES users(id),
        full_name varchar(150) NOT NULL, gender varchar(10) NOT NULL CHECK (gender IN ('male','female','other')), dob date NOT NULL,
        mobile varchar(20), email varchar(255), blood_group varchar(5), address text, city varchar(100), state varchar(100), pincode varchar(10),
        institution varchar(200), course varchar(150), year_of_study smallint CHECK (year_of_study BETWEEN 1 AND 12),
        hostel_id uuid, photo_file_id uuid, joined_on date NOT NULL DEFAULT CURRENT_DATE,
        status varchar(10) NOT NULL DEFAULT 'active' CHECK (status IN ('active','inactive','blocked','alumni')),
        admission_id uuid, ${tail},
        FOREIGN KEY (organization_id, hostel_id) REFERENCES hostels (organization_id, id),
        FOREIGN KEY (organization_id, photo_file_id) REFERENCES file_assets (organization_id, id))`);
      await q('CREATE UNIQUE INDEX students_adm_uq ON students (organization_id, admission_no)');
      await q('CREATE UNIQUE INDEX students_mobile_uq ON students (organization_id, mobile) WHERE deleted_at IS NULL AND mobile IS NOT NULL');
      await q('CREATE INDEX students_list_idx ON students (organization_id, status, lower(full_name)) WHERE deleted_at IS NULL');
      await q('CREATE INDEX students_hostel_idx ON students (organization_id, hostel_id) WHERE deleted_at IS NULL');

      await q(`CREATE TABLE student_status_history (${base}, student_id uuid NOT NULL, from_status varchar(10), to_status varchar(10) NOT NULL, reason varchar(300),
        actor_user_id uuid REFERENCES users(id), created_at timestamptz NOT NULL DEFAULT now(),
        FOREIGN KEY (organization_id, student_id) REFERENCES students (organization_id, id))`);
      await q('CREATE INDEX student_status_hist_idx ON student_status_history (organization_id, student_id, created_at DESC)');
      await makeImmutable(qi, 'student_status_history', tx);

      await q(`CREATE TABLE guardians (${base}, full_name varchar(150) NOT NULL, mobile varchar(20) NOT NULL, email varchar(255), occupation varchar(100), address text, ${tail})`);
      await q('CREATE INDEX guardians_mobile_idx ON guardians (organization_id, mobile) WHERE deleted_at IS NULL');
      await q(`CREATE TABLE student_guardians (${base}, student_id uuid NOT NULL, guardian_id uuid NOT NULL, relation varchar(30) NOT NULL,
        is_primary boolean NOT NULL DEFAULT false, is_emergency boolean NOT NULL DEFAULT false, created_at timestamptz NOT NULL DEFAULT now(), deleted_at timestamptz, UNIQUE (organization_id, id),
        FOREIGN KEY (organization_id, student_id) REFERENCES students (organization_id, id),
        FOREIGN KEY (organization_id, guardian_id) REFERENCES guardians (organization_id, id))`);
      await q('CREATE UNIQUE INDEX student_guardians_uq ON student_guardians (organization_id, student_id, guardian_id) WHERE deleted_at IS NULL');
      await q('CREATE UNIQUE INDEX student_guardians_primary_uq ON student_guardians (organization_id, student_id) WHERE is_primary AND deleted_at IS NULL');

      await q(`CREATE TABLE student_admissions (${base}, application_no varchar(30) NOT NULL,
        full_name varchar(150) NOT NULL, gender varchar(10) NOT NULL CHECK (gender IN ('male','female','other')), dob date NOT NULL, mobile varchar(20), email varchar(255),
        institution varchar(200), course varchar(150), year_of_study smallint CHECK (year_of_study BETWEEN 1 AND 12),
        guardian_name varchar(150), guardian_mobile varchar(20), guardian_relation varchar(30),
        hostel_id uuid, room_type_id uuid, expected_join_date date, notes varchar(500),
        status varchar(10) NOT NULL DEFAULT 'submitted' CHECK (status IN ('submitted','approved','rejected','cancelled','admitted')),
        decided_by uuid REFERENCES users(id), decided_at timestamptz, decision_note varchar(300), student_id uuid, ${tail},
        FOREIGN KEY (organization_id, hostel_id) REFERENCES hostels (organization_id, id),
        FOREIGN KEY (organization_id, room_type_id) REFERENCES room_types (organization_id, id),
        FOREIGN KEY (organization_id, student_id) REFERENCES students (organization_id, id))`);
      await q('CREATE UNIQUE INDEX admissions_no_uq ON student_admissions (organization_id, application_no)');
      await q('CREATE INDEX admissions_status_idx ON student_admissions (organization_id, status, created_at DESC) WHERE deleted_at IS NULL');

      await q(`CREATE TABLE student_documents (${base}, student_id uuid NOT NULL, doc_type varchar(20) NOT NULL CHECK (doc_type IN ('photo','id_proof','address_proof','admission_letter','college_id','medical','other')),
        file_id uuid NOT NULL, status varchar(10) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','verified','rejected')),
        verified_by uuid REFERENCES users(id), verified_at timestamptz, reject_reason varchar(300), ${tail},
        FOREIGN KEY (organization_id, student_id) REFERENCES students (organization_id, id),
        FOREIGN KEY (organization_id, file_id) REFERENCES file_assets (organization_id, id))`);
      await q('CREATE INDEX student_docs_idx ON student_documents (organization_id, student_id) WHERE deleted_at IS NULL');

      for (const t of ['students', 'guardians', 'student_admissions', 'student_documents']) await addUpdatedAtTrigger(qi, t, tx);
      for (const t of ['students', 'student_status_history', 'guardians', 'student_guardians', 'student_admissions', 'student_documents']) await enableTenantRls(qi, t, tx);
    });
  },
  async down(qi) {
    for (const t of ['student_documents', 'student_admissions', 'student_guardians', 'guardians', 'student_status_history', 'students']) await qi.sequelize.query(`DROP TABLE IF EXISTS ${t} CASCADE`);
  },
};
