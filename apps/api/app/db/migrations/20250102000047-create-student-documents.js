'use strict';
const h = require('../migrationHelpers');
const { uuid, str, ts, createdBy, softTail } = h;
module.exports = {
  async up(qi) {
    await qi.sequelize.transaction(async (tx) => {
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
          fks: [
            { fields: ['organization_id', 'student_id'], table: 'students' },
            { fields: ['organization_id', 'file_id'], table: 'file_assets' },
          ],
        },
      );
      await h.index(
        qi,
        tx,
        'student_documents',
        'student_docs_idx',
        ['organization_id', 'student_id'],
        {
          where: h.live,
        },
      );
      await h.addUpdatedAtTrigger(qi, 'student_documents', tx);
      await h.enableTenantRls(qi, 'student_documents', tx);
    });
  },
  async down(qi) {
    await qi.dropTable('student_documents', { cascade: true });
  },
};
