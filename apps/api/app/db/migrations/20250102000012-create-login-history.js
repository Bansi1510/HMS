'use strict';
const h = require('../migrationHelpers');
const { id, uuid, str, bool, createdAt, pg } = h;
module.exports = {
  async up(qi) {
    await qi.sequelize.transaction(async (tx) => {
      await h.table(qi, tx, 'login_history', {
        id,
        user_id: uuid({ ref: 'users', onDelete: 'SET NULL' }),
        mobile_masked: str(20),
        event: str(30, { required: true }),
        success: bool({ required: true }),
        reason: str(60),
        ip: str(64),
        user_agent: str(300),
        created_at: createdAt,
      });
      await h.index(qi, tx, 'login_history', 'login_history_user_idx', [
        'user_id',
        h.desc('created_at'),
      ]);
      await pg.ifRoleExists(qi, tx, 'hms_platform', [
        pg.sqlGrant('INSERT', 'login_history', 'hms_platform'),
      ]);
    });
  },
  async down(qi) {
    await qi.dropTable('login_history', { cascade: true });
  },
};
