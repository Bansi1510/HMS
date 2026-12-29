'use strict';
const { enableTenantRls, makeImmutable } = require('../migrationHelpers');
// deposit_transactions: append-only ledger; corrections are new rows, never edits.
module.exports = {
  async up(qi) {
    await qi.sequelize.transaction(async (tx) => {
      const q = (s) => qi.sequelize.query(s, { transaction: tx });
      const base = 'id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization_id uuid NOT NULL REFERENCES organizations(id)';
      await q(`CREATE TABLE deposit_transactions (${base}, deposit_id uuid NOT NULL, kind varchar(10) NOT NULL CHECK (kind IN ('collect','refund','forfeit')),
        amount numeric(12,2) NOT NULL CHECK (amount > 0), receipt_no varchar(30) NOT NULL, mode varchar(10) CHECK (mode IN ('cash','upi','bank','cheque','card')),
        reference varchar(100), note varchar(300), actor_user_id uuid REFERENCES users(id), created_at timestamptz NOT NULL DEFAULT now(),
        FOREIGN KEY (organization_id, deposit_id) REFERENCES security_deposits (organization_id, id))`);
      await q('CREATE UNIQUE INDEX deposit_tx_receipt_uq ON deposit_transactions (organization_id, receipt_no)');
      await q('CREATE INDEX deposit_tx_idx ON deposit_transactions (organization_id, deposit_id, created_at)');
      await makeImmutable(qi, 'deposit_transactions', tx); // corrections are new rows, never edits
      await q('REVOKE UPDATE, DELETE ON deposit_transactions FROM hms_app');
      await enableTenantRls(qi, 'deposit_transactions', tx);
    });
  },
  async down(qi) {
    await qi.sequelize.query('DROP TABLE IF EXISTS deposit_transactions CASCADE');
  },
};
