'use strict';
const h = require('../migrationHelpers');
const { T, col, id, uuid, str, chr, bool, ts, createdAt, updatedAt } = h;
// OTP requests, login sessions and login history.
module.exports = {
  async up(qi) {
    await qi.sequelize.transaction(async (tx) => {
      // OTPs are never stored in plain text: otp_hash = HMAC-SHA256(secret, mobile:purpose:otp).
      await h.table(qi, tx, 'otp_requests', {
        id,
        mobile: str(20, { required: true }),
        purpose: str(30, { required: true, default: 'login' }),
        otp_hash: chr(64, { required: true }),
        attempts: col(T.SMALLINT, { required: true, default: 0 }),
        max_attempts: col(T.SMALLINT, { required: true, default: 5 }),
        expires_at: ts({ required: true }),
        consumed_at: ts(),
        invalidated_at: ts(),
        ip: str(64),
        created_at: createdAt,
      });
      await h.index(qi, tx, 'otp_requests', 'otp_requests_mobile_idx', [
        'mobile',
        h.desc('created_at'),
      ]);
      await h.index(qi, tx, 'otp_requests', 'otp_requests_ip_idx', ['ip', h.desc('created_at')]);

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
        created_at: createdAt,
        updated_at: updatedAt,
      });
      await h.index(qi, tx, 'user_sessions', 'user_sessions_user_idx', ['user_id'], {
        where: { revoked_at: null },
      });
      await h.addUpdatedAtTrigger(qi, 'user_sessions', tx);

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
    });
  },
  async down(qi) {
    for (const t of ['login_history', 'user_sessions', 'otp_requests']) await qi.dropTable(t);
  },
};
