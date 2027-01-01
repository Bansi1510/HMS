'use strict';
const h = require('../migrationHelpers');
const { T, col, id, str, chr, ts, createdAt, pg } = h;
// OTPs are never stored in plain text: otp_hash = HMAC-SHA256(secret, mobile:purpose:otp).
module.exports = {
  async up(qi) {
    await qi.sequelize.transaction(async (tx) => {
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
      await pg.ifRoleExists(qi, tx, 'hms_platform', [
        pg.sqlGrant('SELECT, INSERT, UPDATE', 'otp_requests', 'hms_platform'),
      ]);
    });
  },
  async down(qi) {
    await qi.dropTable('otp_requests', { cascade: true });
  },
};
