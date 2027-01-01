const crypto = require('crypto');
const { Op } = require('sequelize');
const config = require('../../../config');
const {
  sequelize,
  User,
  Organization,
  OrganizationMember,
  OtpRequest,
  UserSession,
  LoginHistory,
} = require('../../db/models');
const { pick } = require('../../helpers/rowify');
const { withUser } = require('../../db/tenant');
const { sendSms } = require('../../helpers/sms');
const { signAccess } = require('../../helpers/tokenService');
const { AppError, unauthorized, notFound, forbidden } = require('../../../utils/lib/errors');
const pwd = require('../../../utils/lib/password');

const OTP_TTL_MS = 5 * 60 * 1000;
const RESEND_COOLDOWN_MS = 60 * 1000;
const MAX_OTPS_PER_HOUR_MOBILE = 5;
const MAX_OTPS_PER_HOUR_IP = 20;
const REFRESH_TTL_MS = 30 * 24 * 3600 * 1000;

const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');
const otpHash = (mobile, purpose, otp) =>
  crypto.createHmac('sha256', config.otpSecret).update(`${mobile}:${purpose}:${otp}`).digest('hex');
const safeEq = (a, b) =>
  a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
// ---- username + password (generated after the first OTP login) ----
const MAX_FAILED = 5;
const LOCK_MS = 15 * 60 * 1000;
const pickFrom = (set) => set[crypto.randomInt(set.length)];
/** 12 characters, always with an upper-case letter, a lower-case letter and a digit (no look-alike characters). */
function systemPassword() {
  const U = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const L = 'abcdefghjkmnpqrstuvwxyz';
  const N = '23456789';
  const chars = [pickFrom(U), pickFrom(L), pickFrom(N)];
  while (chars.length < 12) chars.push(pickFrom(U + L + N));
  for (let i = chars.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join('');
}
async function uniqueUsername(name) {
  const base =
    String(name || 'user')
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '')
      .slice(0, 12) || 'user';
  for (let i = 0; i < 20; i++) {
    const cand = `${base}${crypto.randomInt(1000, 10000)}`;
    if (!(await User.count({ where: { username: cand }, paranoid: false }))) return cand;
  }
  return `user${crypto.randomBytes(5).toString('hex')}`;
}
const mask = (m) => m.slice(0, -4).replace(/\d/g, '*') + m.slice(-4);

async function logLogin({ userId, mobile, event, success, reason, ip, ua }) {
  await LoginHistory.create({
    userId: userId || null,
    mobileMasked: mask(mobile || ''),
    event,
    success,
    reason: reason || null,
    ip: ip || null,
    userAgent: (ua || '').slice(0, 300),
  });
}

async function requestOtp({ mobile, ip, ua, purpose = 'login' }) {
  const hourAgo = new Date(Date.now() - 3600 * 1000);
  const recent = { created_at: { [Op.gt]: hourAgo } };
  const row = {
    mobile_hour: await OtpRequest.count({ where: { mobile, ...recent } }),
    ip_hour: await OtpRequest.count({ where: { ip: ip || '', ...recent } }),
    last_at: await OtpRequest.max('created_at', { where: { mobile, ...recent } }),
  };
  if (row.last_at && Date.now() - new Date(row.last_at).getTime() < RESEND_COOLDOWN_MS) {
    const wait = Math.ceil(
      (RESEND_COOLDOWN_MS - (Date.now() - new Date(row.last_at).getTime())) / 1000,
    );
    throw new AppError(429, 'OTP_COOLDOWN', `Please wait ${wait}s before requesting another OTP`, {
      retryAfterSeconds: wait,
    });
  }
  if (
    Number(row.mobile_hour) >= MAX_OTPS_PER_HOUR_MOBILE ||
    Number(row.ip_hour) >= MAX_OTPS_PER_HOUR_IP
  ) {
    await logLogin({
      mobile,
      event: 'otp_request',
      success: false,
      reason: 'rate_limited',
      ip,
      ua,
    });
    throw new AppError(429, 'OTP_RATE_LIMIT', 'Too many OTP requests. Try again later.');
  }
  const otp = String(crypto.randomInt(0, 1000000)).padStart(6, '0'); // CSPRNG
  await sequelize.transaction(async (transaction) => {
    // Only the newest OTP is valid.
    await OtpRequest.update(
      { invalidatedAt: new Date() },
      { where: { mobile, purpose, consumedAt: null, invalidatedAt: null }, transaction },
    );
    await OtpRequest.create(
      {
        mobile,
        purpose,
        otpHash: otpHash(mobile, purpose, otp),
        expiresAt: new Date(Date.now() + OTP_TTL_MS),
        ip: ip || null,
      },
      { transaction },
    );
  });
  await sendSms(mobile, `${otp} is your HMS login code. Valid for 5 minutes. Do not share it.`);
  await logLogin({ mobile, event: 'otp_request', success: true, ip, ua });
  const out = {
    expiresInSeconds: OTP_TTL_MS / 1000,
    resendAfterSeconds: RESEND_COOLDOWN_MS / 1000,
  };
  // Local development convenience ONLY (no real SMS provider configured). Never in test/production.
  if (config.env === 'development' && (process.env.SMS_PROVIDER || 'console') === 'console')
    out.devOtp = otp;
  return out;
}

async function issueSession({ user, organizationId, device = {}, ip, ua, sessionId }) {
  const secret = crypto.randomBytes(32).toString('base64url');
  const sid = sessionId || crypto.randomUUID();
  const refreshToken = `${sid}.${secret}`;
  return {
    sid,
    secret,
    refreshToken,
    hash: sha256(refreshToken),
    expiresAt: new Date(Date.now() + REFRESH_TTL_MS),
    organizationId,
    user,
    device,
    ip,
    ua,
  };
}

async function listMemberships(userId) {
  return withUser(userId, async ({ transaction }) => {
    const ms = await OrganizationMember.findAll({
      where: { userId, status: 'active' },
      transaction,
    });
    if (!ms.length) return [];
    const orgs = await Organization.findAll({
      where: { id: ms.map((m) => m.organizationId), status: 'active' },
      transaction,
    });
    const byId = new Map(orgs.map((o) => [o.id, o]));
    return ms
      .filter((m) => byId.has(m.organizationId))
      .map((m) => ({
        organizationId: m.organizationId,
        name: byId.get(m.organizationId).name,
        slug: byId.get(m.organizationId).slug,
        memberType: m.memberType,
      }));
  });
}

/**
 * Shared by tenant login and platform login. Locks the latest live OTP row so concurrent guesses are
 * serialized and counted exactly. Returns { ok: true } or { err }. Failed attempts are persisted, so the
 * caller must commit its transaction normally and raise the error afterwards.
 */
async function consumeOtp({ mobile, purpose, otp, transaction }) {
  const rec = await OtpRequest.findOne({
    where: { mobile, purpose, consumedAt: null, invalidatedAt: null },
    order: [['created_at', 'DESC']],
    transaction,
    lock: transaction.LOCK.UPDATE,
  });
  if (!rec) return { err: 'no_otp' };
  if (new Date(rec.expiresAt) < new Date()) return { err: 'expired' };
  if (rec.attempts >= rec.maxAttempts) return { err: 'locked' };
  if (!safeEq(rec.otpHash, otpHash(mobile, purpose, otp))) {
    await rec.increment('attempts', { transaction });
    return { err: 'mismatch' };
  }
  await rec.update({ consumedAt: new Date() }, { transaction });
  return { ok: true };
}

async function verifyOtp({ mobile, otp, device = {}, ip, ua, purpose = 'login' }) {
  const fail = async (
    reason,
    status = 401,
    code = 'OTP_INVALID',
    msg = 'Invalid or expired OTP',
  ) => {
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
  if (user.err === 'locked')
    await fail('locked', 429, 'OTP_LOCKED', 'Too many incorrect attempts. Request a new OTP.');
  if (user.err) await fail(user.err);
  const u = user.u;
  if (u.status !== 'active') await fail('blocked', 403, 'USER_BLOCKED', 'Account is blocked');

  // First OTP login (or an unfinished one): generate the username and a one-time system password, shown once.
  let credentials = null;
  if (!u.username || u.mustChangePassword) {
    const temporaryPassword = systemPassword();
    await u.update({
      username: u.username || (await uniqueUsername(u.name)),
      passwordHash: pwd.hash(temporaryPassword),
      passwordSetAt: new Date(),
      mustChangePassword: true,
      failedLogins: 0,
      lockedUntil: null,
    });
    credentials = { username: u.username, temporaryPassword };
  }
  const out = await startUserSession(u, { device, ip, ua, event: 'login' });
  return { ...out, mustChangePassword: u.mustChangePassword, credentials };
}

async function startUserSession(u, { device = {}, ip, ua, event }) {
  const memberships = await listMemberships(u.id);
  const active = memberships.length === 1 ? memberships[0].organizationId : null;
  const s = await issueSession({ user: u, organizationId: active, device, ip, ua });
  await UserSession.create({
    id: s.sid,
    userId: u.id,
    organizationId: active,
    refreshHash: s.hash,
    refreshExpiresAt: s.expiresAt,
    deviceId: device.id || null,
    deviceName: device.name || null,
    platform: device.platform || null,
    pushToken: device.pushToken || null,
    ip: ip || null,
    userAgent: (ua || '').slice(0, 300),
  });
  await u.update({ lastLoginAt: new Date() });
  await logLogin({ userId: u.id, mobile: u.mobile, event, success: true, ip, ua });
  return {
    accessToken: signAccess({
      userId: u.id,
      organizationId: active,
      sessionId: s.sid,
      authzVersion: u.authzVersion,
    }),
    refreshToken: s.refreshToken,
    user: { id: u.id, mobile: u.mobile, name: u.name, username: u.username },
    activeOrganizationId: active,
    organizations: memberships,
  };
}

/** Username + password (only after the user replaced the system password). 5 failures lock the account for 15 minutes. */
async function passwordLogin({ username, password, device = {}, ip, ua }) {
  const uname = String(username).trim().toLowerCase();
  const u = await User.findOne({ where: { username: uname } });
  const locked = u?.lockedUntil && new Date(u.lockedUntil) > new Date();
  const ok = pwd.verify(password, u?.passwordHash); // always does the hashing work
  if (!u || u.status !== 'active' || !u.passwordHash || locked || !ok) {
    if (u && !locked) {
      const n = (u.failedLogins || 0) + 1;
      await u.update({
        failedLogins: n,
        lockedUntil: n >= MAX_FAILED ? new Date(Date.now() + LOCK_MS) : u.lockedUntil,
      });
    }
    await logLogin({
      userId: u?.id,
      mobile: u?.mobile || '',
      event: 'password_login',
      success: false,
      reason: !u ? 'unknown_user' : locked ? 'locked' : 'bad_password',
      ip,
      ua,
    });
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid username or password');
  }
  if (u.failedLogins || u.lockedUntil) await u.update({ failedLogins: 0, lockedUntil: null });
  if (u.mustChangePassword)
    throw new AppError(
      403,
      'PASSWORD_CHANGE_REQUIRED',
      'Sign in with your mobile number and OTP first, then set your own password.',
    );
  return {
    ...(await startUserSession(u, { device, ip, ua, event: 'password_login' })),
    mustChangePassword: false,
  };
}

/** Replace the system password (or an old own password). Other sessions are signed out. */
async function changePassword({ userId, sessionId, currentPassword, newPassword, ip, ua }) {
  const u = await User.findByPk(userId);
  if (!u) throw unauthorized();
  const locked = u.lockedUntil && new Date(u.lockedUntil) > new Date();
  if (locked || !pwd.verify(currentPassword, u.passwordHash)) {
    if (!locked) {
      const n = (u.failedLogins || 0) + 1;
      await u.update({
        failedLogins: n,
        lockedUntil: n >= MAX_FAILED ? new Date(Date.now() + LOCK_MS) : u.lockedUntil,
      });
    }
    await logLogin({
      userId,
      mobile: u.mobile,
      event: 'password_change',
      success: false,
      reason: locked ? 'locked' : 'bad_current',
      ip,
      ua,
    });
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Current password is incorrect');
  }
  if (!pwd.strong(newPassword))
    throw new AppError(
      400,
      'WEAK_PASSWORD',
      'Use at least 12 characters with an upper-case letter, a lower-case letter and a digit',
    );
  if (newPassword === currentPassword)
    throw new AppError(
      400,
      'WEAK_PASSWORD',
      'The new password must be different from the current one',
    );
  await u.update({
    passwordHash: pwd.hash(newPassword),
    passwordSetAt: new Date(),
    mustChangePassword: false,
    failedLogins: 0,
    lockedUntil: null,
  });
  await UserSession.update(
    { revokedAt: new Date(), revokedReason: 'password_changed' },
    { where: { userId, revokedAt: null, id: { [Op.ne]: sessionId } } },
  );
  await logLogin({ userId, mobile: u.mobile, event: 'password_change', success: true, ip, ua });
  return { changed: true, username: u.username };
}

/** Refresh-token rotation with reuse detection: a replayed old token revokes the session. */
async function refresh({ refreshToken, ip, ua }) {
  const [sid] = refreshToken.split('.');
  if (!/^[0-9a-f-]{36}$/i.test(sid)) throw unauthorized('Invalid refresh token');
  const hash = sha256(refreshToken);
  return sequelize
    .transaction(async (transaction) => {
      const s = await UserSession.findOne({
        where: { id: sid },
        transaction,
        lock: transaction.LOCK.UPDATE,
      });
      if (!s || s.revokedAt) throw unauthorized('Session expired');
      if (s.prevRefreshHash && safeEq(s.prevRefreshHash, hash)) {
        await s.update({ revokedAt: new Date(), revokedReason: 'refresh_reuse' }, { transaction });
        await logLogin({
          userId: s.userId,
          mobile: '',
          event: 'refresh_reuse',
          success: false,
          reason: 'token_reuse',
          ip,
          ua,
        });
        // Commit the revocation, then reject.
        return { reuse: true };
      }
      if (!safeEq(s.refreshHash, hash) || new Date(s.refreshExpiresAt) < new Date())
        throw unauthorized('Session expired');
      const u = await User.findByPk(s.userId, { transaction });
      if (!u || u.status !== 'active') throw unauthorized('Account unavailable');
      const n = await issueSession({
        user: u,
        organizationId: s.organizationId,
        sessionId: sid,
        ip,
        ua,
      });
      await s.update(
        {
          prevRefreshHash: s.refreshHash,
          refreshHash: n.hash,
          refreshExpiresAt: n.expiresAt,
          lastSeenAt: new Date(),
          ip: ip || null,
        },
        { transaction },
      );
      return {
        accessToken: signAccess({
          userId: u.id,
          organizationId: s.organizationId,
          sessionId: sid,
          authzVersion: u.authzVersion,
        }),
        refreshToken: n.refreshToken,
      };
    })
    .then((r) => {
      if (r.reuse) throw unauthorized('Session expired');
      return r;
    });
}

async function switchOrganization({ auth, organizationId }) {
  const memberships = await listMemberships(auth.userId);
  if (!memberships.some((m) => m.organizationId === organizationId))
    throw forbidden('Not a member of that organization');
  const u = await User.findByPk(auth.userId);
  const n = await issueSession({ user: u, organizationId, sessionId: auth.sessionId });
  await sequelize.transaction(async (transaction) => {
    const s = await UserSession.findOne({
      where: { id: auth.sessionId, revokedAt: null },
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (s)
      await s.update(
        {
          organizationId,
          prevRefreshHash: s.refreshHash,
          refreshHash: n.hash,
          refreshExpiresAt: n.expiresAt,
        },
        { transaction },
      );
  });
  return {
    accessToken: signAccess({
      userId: u.id,
      organizationId,
      sessionId: auth.sessionId,
      authzVersion: u.authzVersion,
    }),
    refreshToken: n.refreshToken,
    activeOrganizationId: organizationId,
  };
}

const revokeSession = async (userId, sessionId, reason = 'logout') =>
  (
    await UserSession.update(
      { revokedAt: new Date(), revokedReason: reason },
      { where: { id: sessionId, userId, revokedAt: null } },
    )
  )[0];
const revokeAll = (userId, reason = 'logout_all') =>
  UserSession.update(
    { revokedAt: new Date(), revokedReason: reason },
    { where: { userId, revokedAt: null } },
  );

async function listSessions(userId, currentSid) {
  const rows = await UserSession.findAll({
    where: { userId, revokedAt: null, refreshExpiresAt: { [Op.gt]: new Date() } },
    order: [['lastSeenAt', 'DESC']],
  });
  return rows.map((r) => ({
    id: r.id,
    deviceName: r.deviceName,
    platform: r.platform,
    ip: r.ip,
    lastSeenAt: r.lastSeenAt,
    createdAt: r.created_at,
    current: r.id === currentSid,
  }));
}
async function loginHistory(userId, limit = 50) {
  return (
    await LoginHistory.findAll({ where: { userId }, order: [['created_at', 'DESC']], limit })
  ).map((h) => pick(h, ['event', 'success', 'reason', 'ip', 'user_agent', 'created_at']));
}
/** Used by authenticate(): is the session still alive and the user active? */
async function assertSessionActive(sessionId, userId) {
  const r = await UserSession.findOne({
    where: { id: sessionId, userId, revokedAt: null, refreshExpiresAt: { [Op.gt]: new Date() } },
    attributes: ['impersonatedBy'],
    include: [
      {
        model: User,
        as: 'user',
        required: true,
        attributes: ['mustChangePassword'],
        where: { status: 'active' },
      },
    ],
  });
  return r
    ? { impersonatedBy: r.impersonatedBy || null, mustChangePassword: !!r.user.mustChangePassword }
    : null;
}
module.exports = {
  systemPassword,
  uniqueUsername,
  consumeOtp,
  logLogin,
  sha256,
  safeEq,
  mask,
  requestOtp,
  verifyOtp,
  passwordLogin,
  changePassword,
  refresh,
  switchOrganization,
  revokeSession,
  revokeAll,
  listSessions,
  loginHistory,
  assertSessionActive,
  listMemberships,
  notFound,
  Op,
};
