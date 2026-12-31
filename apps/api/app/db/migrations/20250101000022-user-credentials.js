'use strict';
const h = require('../migrationHelpers');
const { text, str, int, bool, ts } = h;
// Username + password for tenant users. The first OTP login generates a username and a one-time system password
// (must_change_password); password login only works after the user has replaced it with their own.
const COLUMNS = {
  username: str(40),
  password_hash: text(),
  password_set_at: ts(),
  must_change_password: bool({ required: true, default: false }),
  failed_logins: int({ required: true, default: 0 }),
  locked_until: ts(),
};
module.exports = {
  async up(qi) {
    await qi.sequelize.transaction(async (tx) => {
      for (const [name, def] of Object.entries(COLUMNS)) await qi.addColumn('users', name, def, { transaction: tx });
      await h.index(qi, tx, 'users', 'users_username_uq', [h.lower('username')], { unique: true, where: { username: { [h.Op.ne]: null }, deleted_at: null } });
    });
  },
  async down(qi) {
    await qi.removeIndex('users', 'users_username_uq');
    for (const name of Object.keys(COLUMNS)) await qi.removeColumn('users', name);
  },
};
