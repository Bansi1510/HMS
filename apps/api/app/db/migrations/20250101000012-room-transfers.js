'use strict';
const { enableTenantRls, makeImmutable } = require('../migrationHelpers');
// room_transfers: immutable record of every bed transfer.
module.exports = {
  async up(qi) {
    await qi.sequelize.transaction(async (tx) => {
      const q = (s) => qi.sequelize.query(s, { transaction: tx });
      const base = 'id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization_id uuid NOT NULL REFERENCES organizations(id)';
      await q(`CREATE TABLE room_transfers (${base}, student_id uuid NOT NULL, from_allocation_id uuid NOT NULL, to_allocation_id uuid NOT NULL, from_bed_id uuid NOT NULL, to_bed_id uuid NOT NULL,
        reason varchar(300) NOT NULL, actor_user_id uuid REFERENCES users(id), created_at timestamptz NOT NULL DEFAULT now(),
        FOREIGN KEY (organization_id, student_id) REFERENCES students (organization_id, id),
        FOREIGN KEY (organization_id, from_allocation_id) REFERENCES bed_allocations (organization_id, id),
        FOREIGN KEY (organization_id, to_allocation_id) REFERENCES bed_allocations (organization_id, id))`);
      await q('CREATE INDEX room_transfers_idx ON room_transfers (organization_id, student_id, created_at DESC)');
      await makeImmutable(qi, 'room_transfers', tx);
      await q('REVOKE UPDATE, DELETE ON room_transfers FROM hms_app');
      await enableTenantRls(qi, 'room_transfers', tx);
    });
  },
  async down(qi) {
    await qi.sequelize.query('DROP TABLE IF EXISTS room_transfers CASCADE');
  },
};
