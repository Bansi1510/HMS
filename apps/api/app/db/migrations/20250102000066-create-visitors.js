'use strict';
const h = require('../migrationHelpers');
const { uuid, str, ts, createdBy } = h;
// Gate register with an approval step, check-in and check-out.
const fk = (field, table) => ({ fields: ['organization_id', field], table });
module.exports = {
  async up(qi) {
    await qi.sequelize.transaction(async (tx) => {
      await h.tenantTable(
        qi,
        tx,
        'visitors',
        {
          hostel_id: uuid({ required: true }),
          student_id: uuid({ required: true }),
          visitor_name: str(120, { required: true }),
          phone: str(20),
          relation: str(40),
          purpose: str(200),
          id_proof_type: str(20),
          id_proof_no: str(40),
          status: str(12, { required: true, default: 'pending' }),
          expected_at: ts(),
          checked_in_at: ts(),
          checked_out_at: ts(),
          decided_by: createdBy,
          decided_at: ts(),
          decision_note: str(300),
          created_by: createdBy,
          ...h.softTail,
        },
        {
          checks: [['status', ['pending', 'approved', 'rejected', 'checked_in', 'checked_out']]],
          fks: [fk('hostel_id', 'hostels'), fk('student_id', 'students')],
        },
      );
      await h.index(
        qi,
        tx,
        'visitors',
        'visitor_hostel_idx',
        ['organization_id', 'hostel_id', 'status', h.desc('created_at')],
        { where: h.live },
      );
      await h.index(qi, tx, 'visitors', 'visitor_student_idx', ['organization_id', 'student_id'], {
        where: h.live,
      });
      await h.addUpdatedAtTrigger(qi, 'visitors', tx);
      await h.enableTenantRls(qi, 'visitors', tx);
    });
  },
  async down(qi) {
    await qi.dropTable('visitors', { cascade: true });
  },
};
