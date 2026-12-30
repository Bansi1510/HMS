'use strict';
const h = require('../migrationHelpers');
const { uuid, pg } = h;
// Super Admin "enter organization" (support) sessions: a normal tenant session row marked with the platform admin who opened it.
module.exports = {
  async up(qi) {
    await qi.sequelize.transaction(async (tx) => {
      await qi.addColumn('user_sessions', 'impersonated_by', uuid({ ref: 'platform_admins' }), {
        transaction: tx,
      });
      await h.index(qi, tx, 'user_sessions', 'user_sessions_imp_idx', ['impersonated_by'], {
        where: { impersonated_by: { [h.Op.ne]: null } },
      });
      await pg.ifRoleExists(qi, tx, 'hms_platform', [
        pg.sqlGrant('INSERT', 'user_sessions', 'hms_platform'),
      ]);
    });
  },
  async down(qi) {
    await qi.removeIndex('user_sessions', 'user_sessions_imp_idx');
    await qi.removeColumn('user_sessions', 'impersonated_by');
  },
};
