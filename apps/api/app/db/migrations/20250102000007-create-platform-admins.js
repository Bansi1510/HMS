'use strict';
const h = require('../migrationHelpers');
const { id, str, text, int, ts, createdAt, updatedAt, pg } = h;
// Platform (Super Admin) identities are a SEPARATE realm from tenant users. Sign in by mobile+OTP or username+password (scrypt hash only).
module.exports = {
  async up(qi) {
    await qi.sequelize.transaction(async (tx) => {
      await h.table(
        qi,
        tx,
        'platform_admins',
        {
          id,
          mobile: str(20, { required: true, unique: true }),
          name: str(150, { required: true }),
          email: str(255),
          role: str(20, { required: true, default: 'super_admin' }),
          status: str(20, { required: true, default: 'active' }),
          last_login_at: ts(),
          password_hash: text(),
          password_set_at: ts(),
          failed_logins: int({ required: true, default: 0 }),
          locked_until: ts(),
          username: str(40),
          created_at: createdAt,
          updated_at: updatedAt,
        },
        {
          checks: [
            ['role', ['super_admin', 'support']],
            ['status', ['active', 'disabled']],
          ],
        },
      );
      await h.index(
        qi,
        tx,
        'platform_admins',
        'platform_admins_username_uq',
        [h.lower('username')],
        {
          unique: true,
          where: { username: { [h.Op.ne]: null } },
        },
      );
      await h.addUpdatedAtTrigger(qi, 'platform_admins', tx);
      // hms_app (tenant runtime) must NEVER touch platform tables.
      await pg.revoke(qi, tx, 'ALL', 'platform_admins', 'hms_app');
      await pg.ifRoleExists(qi, tx, 'hms_platform', [
        pg.sqlGrant('SELECT, INSERT, UPDATE', 'platform_admins', 'hms_platform'),
      ]);
    });
  },
  async down(qi) {
    await qi.dropTable('platform_admins', { cascade: true });
  },
};
