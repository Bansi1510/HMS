'use strict';
const h = require('../migrationHelpers');
const { uuid, createdAt, updatedAt, createdBy } = h;
// security_deposits: one account per student; the balance is never stored (it is the ledger sum).
const fk = (field, table) => ({ fields: ['organization_id', field], table });
module.exports = {
  async up(qi) {
    await qi.sequelize.transaction(async (tx) => {
      await h.tenantTable(
        qi,
        tx,
        'security_deposits',
        {
          student_id: uuid({ required: true }),
          allocation_id: uuid(),
          created_by: createdBy,
          created_at: createdAt,
          updated_at: updatedAt,
        },
        { fks: [fk('student_id', 'students'), fk('allocation_id', 'bed_allocations')] },
      );
      await h.index(qi, tx, 'security_deposits', 'deposits_student_idx', [
        'organization_id',
        'student_id',
      ]);
      await h.addUpdatedAtTrigger(qi, 'security_deposits', tx);
      await h.enableTenantRls(qi, 'security_deposits', tx);
    });
  },
  async down(qi) {
    await qi.dropTable('security_deposits', { cascade: true });
  },
};
