'use strict';
const h = require('../migrationHelpers');
// System Admin (platform admin) signs in with a username + password; mobile + OTP keeps working.
module.exports = {
  async up(qi) {
    await qi.sequelize.transaction(async (tx) => {
      await qi.addColumn('platform_admins', 'username', h.str(40), { transaction: tx });
      await h.index(qi, tx, 'platform_admins', 'platform_admins_username_uq', [h.lower('username')], { unique: true, where: { username: { [h.Op.ne]: null } } });
    });
  },
  async down(qi) {
    await qi.removeIndex('platform_admins', 'platform_admins_username_uq');
    await qi.removeColumn('platform_admins', 'username');
  },
};
