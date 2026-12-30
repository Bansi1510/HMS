'use strict';
const { T, text, int, ts } = require('../migrationHelpers');
// Optional password login for platform admins (OTP login keeps working). Only a salted scrypt hash is stored.
const COLUMNS = {
  password_hash: text(),
  password_set_at: ts(),
  failed_logins: int({ required: true, default: 0 }),
  locked_until: ts(),
};
module.exports = {
  async up(qi) {
    await qi.sequelize.transaction(async (transaction) => {
      for (const [name, def] of Object.entries(COLUMNS))
        await qi.addColumn('platform_admins', name, def, { transaction });
    });
  },
  async down(qi) {
    for (const name of Object.keys(COLUMNS)) await qi.removeColumn('platform_admins', name);
  },
};
