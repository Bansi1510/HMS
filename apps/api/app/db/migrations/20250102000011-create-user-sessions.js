'use strict';
const h = require('../migrationHelpers');
const { id, uuid, str, chr, ts, createdAt, updatedAt, pg } = h;
// Login sessions. impersonated_by marks a Super Admin "enter organization" (support) session.
module.exports = {
  async up(qi) {
    await qi.sequelize.transaction(async (tx) => {
      await h.table(qi, tx, 'user_sessions', {
        id,
        user_id: uuid({ required: true, ref: 'users', onDelete: 'CASCADE' }),
        organization_id: uuid({ ref: 'organizations', onDelete: 'SET NULL' }),
        refresh_hash: chr(64, { required: true }),
        prev_refresh_hash: chr(64),
        refresh_expires_at: ts({ required: true }),
        device_id: str(100),
        device_name: str(150),
        platform: str(20),
        push_token: str(512),
        ip: str(64),
        user_agent: str(300),
        last_seen_at: createdAt,
        revoked_at: ts(),
        revoked_reason: str(40),
        impersonated_by: uuid({ ref: 'platform_admins' }),
        created_at: createdAt,
        updated_at: updatedAt,
      });
      await h.index(qi, tx, 'user_sessions', 'user_sessions_user_idx', ['user_id'], {
        where: { revoked_at: null },
      });
      await h.index(qi, tx, 'user_sessions', 'user_sessions_imp_idx', ['impersonated_by'], {
        where: { impersonated_by: { [h.Op.ne]: null } },
      });
      await h.addUpdatedAtTrigger(qi, 'user_sessions', tx);
      await pg.ifRoleExists(qi, tx, 'hms_platform', [
        pg.sqlGrant('INSERT', 'user_sessions', 'hms_platform'),
      ]);
    });
  },
  async down(qi) {
    await qi.dropTable('user_sessions', { cascade: true });
  },
};
