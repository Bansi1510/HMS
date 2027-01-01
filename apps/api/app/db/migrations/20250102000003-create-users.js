'use strict';
const h = require('../migrationHelpers');
const { id, str, text, int, bool, ts, createdAt, updatedAt } = h;
// Global identity. Username + password are generated on the first OTP login (must_change_password until the user sets their own).
module.exports = {
  async up(qi) {
    await qi.sequelize.transaction(async (tx) => {
      await h.table(
        qi,
        tx,
        'users',
        {
          id,
          mobile: str(20, { required: true }),
          name: str(150),
          email: str(255),
          status: str(20, { required: true, default: 'active' }),
          authz_version: int({ required: true, default: 1 }),
          last_login_at: ts(),
          username: str(40),
          password_hash: text(),
          password_set_at: ts(),
          must_change_password: bool({ required: true, default: false }),
          failed_logins: int({ required: true, default: 0 }),
          locked_until: ts(),
          created_at: createdAt,
          updated_at: updatedAt,
          deleted_at: ts(),
        },
        { checks: [['status', ['active', 'blocked']]] },
      );
      await h.index(qi, tx, 'users', 'users_mobile_uq', ['mobile'], {
        unique: true,
        where: h.live,
      });
      await h.index(qi, tx, 'users', 'users_username_uq', [h.lower('username')], {
        unique: true,
        where: { username: { [h.Op.ne]: null }, deleted_at: null },
      });
      await h.addUpdatedAtTrigger(qi, 'users', tx);
    });
  },
  async down(qi) {
    await qi.dropTable('users', { cascade: true });
  },
};
