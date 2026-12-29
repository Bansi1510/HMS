'use strict';
// Optional password login for platform admins (OTP login keeps working). Only a salted scrypt hash is stored.
module.exports = {
  async up(qi) {
    await qi.sequelize.query(`ALTER TABLE platform_admins
      ADD COLUMN IF NOT EXISTS password_hash text,
      ADD COLUMN IF NOT EXISTS password_set_at timestamptz,
      ADD COLUMN IF NOT EXISTS failed_logins int NOT NULL DEFAULT 0,
      ADD COLUMN IF NOT EXISTS locked_until timestamptz`);
  },
  async down(qi) {
    await qi.sequelize.query('ALTER TABLE platform_admins DROP COLUMN IF EXISTS password_hash, DROP COLUMN IF EXISTS password_set_at, DROP COLUMN IF EXISTS failed_logins, DROP COLUMN IF EXISTS locked_until');
  },
};
