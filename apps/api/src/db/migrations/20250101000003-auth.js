'use strict';
const { addUpdatedAtTrigger } = require('../migrationHelpers');
module.exports = {
  async up(qi) {
    await qi.sequelize.transaction(async (tx) => {
      const q = (s) => qi.sequelize.query(s, { transaction: tx });
      // OTPs are never stored in plain text: otp_hash = HMAC-SHA256(secret, mobile:purpose:otp).
      await q(`CREATE TABLE otp_requests (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        mobile varchar(20) NOT NULL,
        purpose varchar(30) NOT NULL DEFAULT 'login',
        otp_hash char(64) NOT NULL,
        attempts smallint NOT NULL DEFAULT 0,
        max_attempts smallint NOT NULL DEFAULT 5,
        expires_at timestamptz NOT NULL,
        consumed_at timestamptz,
        invalidated_at timestamptz,
        ip varchar(64),
        created_at timestamptz NOT NULL DEFAULT now()
      )`);
      await q(`CREATE INDEX otp_requests_mobile_idx ON otp_requests (mobile, created_at DESC)`);
      await q(`CREATE INDEX otp_requests_ip_idx ON otp_requests (ip, created_at DESC)`);

      await q(`CREATE TABLE user_sessions (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        organization_id uuid REFERENCES organizations(id) ON DELETE SET NULL,
        refresh_hash char(64) NOT NULL,
        prev_refresh_hash char(64),
        refresh_expires_at timestamptz NOT NULL,
        device_id varchar(100),
        device_name varchar(150),
        platform varchar(20),
        push_token varchar(512),
        ip varchar(64),
        user_agent varchar(300),
        last_seen_at timestamptz NOT NULL DEFAULT now(),
        revoked_at timestamptz,
        revoked_reason varchar(40),
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
      )`);
      await q(`CREATE INDEX user_sessions_user_idx ON user_sessions (user_id) WHERE revoked_at IS NULL`);
      await addUpdatedAtTrigger(qi, 'user_sessions', tx);

      await q(`CREATE TABLE login_history (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id uuid REFERENCES users(id) ON DELETE SET NULL,
        mobile_masked varchar(20),
        event varchar(30) NOT NULL,
        success boolean NOT NULL,
        reason varchar(60),
        ip varchar(64),
        user_agent varchar(300),
        created_at timestamptz NOT NULL DEFAULT now()
      )`);
      await q(`CREATE INDEX login_history_user_idx ON login_history (user_id, created_at DESC)`);
    });
  },
  async down(qi) {
    for (const t of ['login_history', 'user_sessions', 'otp_requests']) await qi.sequelize.query(`DROP TABLE IF EXISTS ${t}`);
  },
};
