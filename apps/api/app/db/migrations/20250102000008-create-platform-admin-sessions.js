'use strict';
const h = require('../migrationHelpers');
const { id, uuid, str, chr, ts, createdAt, updatedAt, pg } = h;
module.exports = {
  async up(qi) {
    await qi.sequelize.transaction(async (tx) => {
      await h.table(qi, tx, 'platform_admin_sessions', {
        id,
        admin_id: uuid({ required: true, ref: 'platform_admins', onDelete: 'CASCADE' }),
        refresh_hash: chr(64, { required: true }),
        prev_refresh_hash: chr(64),
        refresh_expires_at: ts({ required: true }),
        ip: str(64),
        user_agent: str(300),
        last_seen_at: createdAt,
        revoked_at: ts(),
        revoked_reason: str(40),
        created_at: createdAt,
        updated_at: updatedAt,
      });
      await h.index(
        qi,
        tx,
        'platform_admin_sessions',
        'platform_sessions_admin_idx',
        ['admin_id'],
        {
          where: { revoked_at: null },
        },
      );
      await h.addUpdatedAtTrigger(qi, 'platform_admin_sessions', tx);
      await pg.revoke(qi, tx, 'ALL', 'platform_admin_sessions', 'hms_app');
      await pg.ifRoleExists(qi, tx, 'hms_platform', [
        pg.sqlGrant('SELECT, INSERT, UPDATE', 'platform_admin_sessions', 'hms_platform'),
      ]);
    });
  },
  async down(qi) {
    await qi.dropTable('platform_admin_sessions', { cascade: true });
  },
};
