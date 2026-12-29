const crypto = require('crypto');
const { Op } = require('sequelize');
const config = require('../../../config');
const { sequelize, User, Organization, OrganizationMember } = require('../../db/models');
const { withUser } = require('../../db/tenant');
const { sendSms } = require('../../helpers/sms');
const { signAccess } = require('../../helpers/tokenService');
const { AppError, unauthorized, notFound, forbidden } = require('../../../utils/lib/errors');

const OTP_TTL_MS = 5 * 60 * 1000;
const RESEND_COOLDOWN_MS = 60 * 1000;
const MAX_OTPS_PER_HOUR_MOBILE = 5;
const MAX_OTPS_PER_HOUR_IP = 20;
const REFRESH_TTL_MS = 30 * 24 * 3600 * 1000;

const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');
const otpHash = (mobile, purpose, otp) => crypto.createHmac('sha256', config.otpSecret).update(`${mobile}:${purpose}:${otp}`).digest('hex');
const safeEq = (a, b) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
const mask = (m) => m.slice(0, -4).replace(/\d/g, '*') + m.slice(-4);

async function logLogin({ userId, mobile, event, success, reason, ip, ua }) {
  await sequelize.query(
    'INSERT INTO login_history (user_id, mobile_masked, event, success, reason, ip, user_agent) VALUES (:userId,:m,:event,:success,:reason,:ip,:ua)',
    { replacements: { userId: userId || null, m: mask(mobile || ''), event, success, reason: reason || null, ip: ip || null, ua: (ua || '').slice(0, 300) } },
  );
}

async function requestOtp({ mobile, ip, ua, purpose = 'login' }) {
  const hourAgo = new Date(Date.now() - 3600 * 1000);
  const [[row]] = await sequelize.query(
    `SELECT count(*) FILTER (WHERE mobile=:mobile AND created_at>:hourAgo) AS mobile_hour,
            count(*) FILTER (WHERE ip=:ip AND created_at>:hourAgo) AS ip_hour,
            max(created_at) FILTER (WHERE mobile=:mobile) AS last_at
       FROM otp_requests WHERE created_at > :hourAgo`,
    { replacements: { mobile, ip: ip || '', hourAgo } },
  );
  if (row.last_at && Date.now() - new Date(row.last_at).getTime() < RESEND_COOLDOWN_MS) {
    const wait = Math.ceil((RESEND_COOLDOWN_MS - (Date.now() - new Date(row.last_at).getTime())) / 1000);
    throw new AppError(429, 'OTP_COOLDOWN', `Please wait ${wait}s before requesting another OTP`, { retryAfterSeconds: wait });
  }
  if (Number(row.mobile_hour) >= MAX_OTPS_PER_HOUR_MOBILE || Number(row.ip_hour) >= MAX_OTPS_PER_HOUR_IP) {
    await logLogin({ mobile, event: 'otp_request', success: false, reason: 'rate_limited', ip, ua });
    throw new AppError(429, 'OTP_RATE_LIMIT', 'Too many OTP requests. Try again later.');
  }
  const otp = String(crypto.randomInt(0, 1000000)).padStart(6, '0'); // CSPRNG
  await sequelize.transaction(async (transaction) => {
    // Only the newest OTP is valid.
    await sequelize.query('UPDATE otp_requests SET invalidated_at = now() WHERE mobile=:mobile AND purpose=:purpose AND consumed_at IS NULL AND invalidated_at IS NULL',
      { replacements: { mobile, purpose }, transaction });
    await sequelize.query(
      'INSERT INTO otp_requests (mobile, purpose, otp_hash, expires_at, ip) VALUES (:mobile,:purpose,:hash,:exp,:ip)',
      { replacements: { mobile, purpose, hash: otpHash(mobile, purpose, otp), exp: new Date(Date.now() + OTP_TTL_MS), ip: ip || null }, transaction },
    );
  });
  await sendSms(mobile, `${otp} is your HMS login code. Valid for 5 minutes. Do not share it.`);
  await logLogin({ mobile, event: 'otp_request', success: true, ip, ua });
  const out = { expiresInSeconds: OTP_TTL_MS / 1000, resendAfterSeconds: RESEND_COOLDOWN_MS / 1000 };
  // Local development convenience ONLY (no real SMS provider configured). Never in test/production.
  if (config.env === 'development' && (process.env.SMS_PROVIDER || 'console') === 'console') out.devOtp = otp;
  return out;
}

async function issueSession({ user, organizationId, device = {}, ip, ua, sessionId }) {
  const secret = crypto.randomBytes(32).toString('base64url');
  const sid = sessionId || crypto.randomUUID();
  const refreshToken = `${sid}.${secret}`;
  return { sid, secret, refreshToken, hash: sha256(refreshToken), expiresAt: new Date(Date.now() + REFRESH_TTL_MS), organizationId, user, device, ip, ua };
}

async function listMemberships(userId) {
  return withUser(userId, async ({ transaction }) => {
    const ms = await OrganizationMember.findAll({ where: { userId, status: 'active' }, transaction });
    if (!ms.length) return [];
    const orgs = await Organization.findAll({ where: { id: ms.map((m) => m.organizationId), status: 'active' }, transaction });
    const byId = new Map(orgs.map((o) => [o.id, o]));
    return ms.filter((m) => byId.has(m.organizationId)).map((m) => ({
      organizationId: m.organizationId, name: byId.get(m.organizationId).name, slug: byId.get(m.organizationId).slug, memberType: m.memberType,
    }));
  });
}

/**
 * Shared by tenant login and platform login. Locks the latest live OTP row so concurrent guesses are
 * serialized and counted exactly. Returns { ok: true } or { err }. Failed attempts are persisted, so the
 * caller must commit its transaction normally and raise the error afterwards.
 */
async function consumeOtp({ mobile, purpose, otp, transaction }) {
  const [[rec]] = await sequelize.query(
    `SELECT * FROM otp_requests WHERE mobile=:mobile AND purpose=:purpose AND consumed_at IS NULL AND invalidated_at IS NULL
     ORDER BY created_at DESC LIMIT 1 FOR UPDATE`, { replacements: { mobile, purpose }, transaction });
  if (!rec) return { err: 'no_otp' };
  if (new Date(rec.expires_at) < new Date()) return { err: 'expired' };
  if (rec.attempts >= rec.max_attempts) return { err: 'locked' };
  if (!safeEq(rec.otp_hash, otpHash(mobile, purpose, otp))) {
    await sequelize.query('UPDATE otp_requests SET attempts = attempts + 1 WHERE id=:id', { replacements: { id: rec.id }, transaction });
    return { err: 'mismatch' };
  }
  await sequelize.query('UPDATE otp_requests SET consumed_at = now() WHERE id=:id', { replacements: { id: rec.id }, transaction });
  return { ok: true };
}

async function verifyOtp({ mobile, otp, device = {}, ip, ua, purpose = 'login' }) {
  const fail = async (reason, status = 401, code = 'OTP_INVALID', msg = 'Invalid or expired OTP') => {
    await logLogin({ mobile, event: 'otp_verify', success: false, reason, ip, ua });
    throw new AppError(status, code, msg);
  };
  const user = await sequelize.transaction(async (transaction) => {
    const chk = await consumeOtp({ mobile, purpose, otp, transaction });
    if (chk.err) return chk;
    let u = await User.findOne({ where: { mobile }, transaction });
    if (!u) u = await User.create({ mobile }, { transaction });
    return { u };
  });
  // mismatch increments must persist, so the tx above commits normally and errors are raised after it.
  if (user.err === 'locked') await fail('locked', 429, 'OTP_LOCKED', 'Too many incorrect attempts. Request a new OTP.');
  if (user.err) await fail(user.err);
  const u = user.u;
  if (u.status !== 'active') await fail('blocked', 403, 'USER_BLOCKED', 'Account is blocked');

  const memberships = await listMemberships(u.id);
  const active = memberships.length === 1 ? memberships[0].organizationId : null;
  const s = await issueSession({ user: u, organizationId: active, device, ip, ua });
  await sequelize.query(
    `INSERT INTO user_sessions (id, user_id, organization_id, refresh_hash, refresh_expires_at, device_id, device_name, platform, push_token, ip, user_agent)
     VALUES (:id,:uid,:oid,:hash,:exp,:did,:dn,:pl,:pt,:ip,:ua)`,
    { replacements: { id: s.sid, uid: u.id, oid: active, hash: s.hash, exp: s.expiresAt, did: device.id || null, dn: device.name || null, pl: device.platform || null, pt: device.pushToken || null, ip: ip || null, ua: (ua || '').slice(0, 300) } },
  );
  await u.update({ lastLoginAt: new Date() });
  await logLogin({ userId: u.id, mobile, event: 'login', success: true, ip, ua });
  return {
    accessToken: signAccess({ userId: u.id, organizationId: active, sessionId: s.sid, authzVersion: u.authzVersion }),
    refreshToken: s.refreshToken,
    user: { id: u.id, mobile: u.mobile, name: u.name },
    activeOrganizationId: active,
    organizations: memberships,
  };
}

/** Refresh-token rotation with reuse detection: a replayed old token revokes the session. */
async function refresh({ refreshToken, ip, ua }) {
  const [sid] = refreshToken.split('.');
  if (!/^[0-9a-f-]{36}$/i.test(sid)) throw unauthorized('Invalid refresh token');
  const hash = sha256(refreshToken);
  return sequelize.transaction(async (transaction) => {
    const [[s]] = await sequelize.query('SELECT * FROM user_sessions WHERE id=:sid FOR UPDATE', { replacements: { sid }, transaction });
    if (!s || s.revoked_at) throw unauthorized('Session expired');
    if (s.prev_refresh_hash && safeEq(s.prev_refresh_hash, hash)) {
      await sequelize.query("UPDATE user_sessions SET revoked_at=now(), revoked_reason='refresh_reuse' WHERE id=:sid", { replacements: { sid }, transaction });
      await logLogin({ userId: s.user_id, mobile: '', event: 'refresh_reuse', success: false, reason: 'token_reuse', ip, ua });
      // Commit the revocation, then reject.
      return { reuse: true };
    }
    if (!safeEq(s.refresh_hash, hash) || new Date(s.refresh_expires_at) < new Date()) throw unauthorized('Session expired');
    const u = await User.findByPk(s.user_id, { transaction });
    if (!u || u.status !== 'active') throw unauthorized('Account unavailable');
    const n = await issueSession({ user: u, organizationId: s.organization_id, sessionId: sid, ip, ua });
    await sequelize.query(
      `UPDATE user_sessions SET prev_refresh_hash=refresh_hash, refresh_hash=:hash, refresh_expires_at=:exp, last_seen_at=now(), ip=:ip WHERE id=:sid`,
      { replacements: { hash: n.hash, exp: n.expiresAt, ip: ip || null, sid }, transaction });
    return { accessToken: signAccess({ userId: u.id, organizationId: s.organization_id, sessionId: sid, authzVersion: u.authzVersion }), refreshToken: n.refreshToken };
  }).then((r) => { if (r.reuse) throw unauthorized('Session expired'); return r; });
}

async function switchOrganization({ auth, organizationId }) {
  const memberships = await listMemberships(auth.userId);
  if (!memberships.some((m) => m.organizationId === organizationId)) throw forbidden('Not a member of that organization');
  const u = await User.findByPk(auth.userId);
  const n = await issueSession({ user: u, organizationId, sessionId: auth.sessionId });
  await sequelize.query(
    'UPDATE user_sessions SET organization_id=:oid, prev_refresh_hash=refresh_hash, refresh_hash=:hash, refresh_expires_at=:exp WHERE id=:sid AND revoked_at IS NULL',
    { replacements: { oid: organizationId, hash: n.hash, exp: n.expiresAt, sid: auth.sessionId } });
  return { accessToken: signAccess({ userId: u.id, organizationId, sessionId: auth.sessionId, authzVersion: u.authzVersion }), refreshToken: n.refreshToken, activeOrganizationId: organizationId };
}

const revokeSession = (userId, sessionId, reason = 'logout') =>
  sequelize.query('UPDATE user_sessions SET revoked_at=now(), revoked_reason=:reason WHERE id=:sessionId AND user_id=:userId AND revoked_at IS NULL',
    { replacements: { userId, sessionId, reason } }).then(([, meta]) => meta.rowCount || 0);
const revokeAll = (userId, reason = 'logout_all') =>
  sequelize.query('UPDATE user_sessions SET revoked_at=now(), revoked_reason=:reason WHERE user_id=:userId AND revoked_at IS NULL', { replacements: { userId, reason } });

async function listSessions(userId, currentSid) {
  const [rows] = await sequelize.query(
    `SELECT id, device_name, platform, ip, last_seen_at, created_at FROM user_sessions
      WHERE user_id=:userId AND revoked_at IS NULL AND refresh_expires_at > now() ORDER BY last_seen_at DESC`, { replacements: { userId } });
  return rows.map((r) => ({ id: r.id, deviceName: r.device_name, platform: r.platform, ip: r.ip, lastSeenAt: r.last_seen_at, createdAt: r.created_at, current: r.id === currentSid }));
}
async function loginHistory(userId, limit = 50) {
  const [rows] = await sequelize.query('SELECT event, success, reason, ip, user_agent, created_at FROM login_history WHERE user_id=:userId ORDER BY created_at DESC LIMIT :limit', { replacements: { userId, limit } });
  return rows;
}
/** Used by authenticate(): is the session still alive and the user active? */
async function assertSessionActive(sessionId, userId) {
  const [[r]] = await sequelize.query(
    `SELECT s.impersonated_by FROM user_sessions s JOIN users u ON u.id = s.user_id
      WHERE s.id=:sessionId AND s.user_id=:userId AND s.revoked_at IS NULL AND s.refresh_expires_at > now() AND u.status='active' AND u.deleted_at IS NULL`,
    { replacements: { sessionId, userId } });
  return r ? { impersonatedBy: r.impersonated_by || null } : null;
}
module.exports = { consumeOtp, logLogin, sha256, safeEq, mask, requestOtp, verifyOtp, refresh, switchOrganization, revokeSession, revokeAll, listSessions, loginHistory, assertSessionActive, listMemberships, notFound, Op };
