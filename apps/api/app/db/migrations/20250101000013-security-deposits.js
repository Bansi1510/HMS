'use strict';
const { enableTenantRls, addUpdatedAtTrigger } = require('../migrationHelpers');
// security_deposits: one account per student; the balance is never stored (it is the ledger sum).
module.exports = {
  async up(qi) {
    await qi.sequelize.transaction(async (tx) => {
      const q = (s) => qi.sequelize.query(s, { transaction: tx });
      const base = 'id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization_id uuid NOT NULL REFERENCES organizations(id)';
      await q(`CREATE TABLE security_deposits (${base}, student_id uuid NOT NULL, allocation_id uuid, created_by uuid REFERENCES users(id),
        created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), UNIQUE (organization_id, id),
        FOREIGN KEY (organization_id, student_id) REFERENCES students (organization_id, id),
        FOREIGN KEY (organization_id, allocation_id) REFERENCES bed_allocations (organization_id, id))`);
      await q('CREATE INDEX deposits_student_idx ON security_deposits (organization_id, student_id)');
      await addUpdatedAtTrigger(qi, 'security_deposits', tx);
      await enableTenantRls(qi, 'security_deposits', tx);
    });
  },
  async down(qi) {
    await qi.sequelize.query('DROP TABLE IF EXISTS security_deposits CASCADE');
  },
};
