const crypto = require('crypto');
const { Op } = require('sequelize');
const jwt = require('jsonwebtoken');
const config = require('../../../config');
const { platformDb, P } = require('../../db/platform');
const { sequelize } = require('../../db');
const auth = require('../auth/auth.service');
const { sendSms } = require('../../helpers/sms');
const pw = require('../../../utils/lib/password');
const { AppError, unauthorized, forbidden } = require('../../../utils/lib/errors');

const PURPOSE = 'platform_login';
const REFRESH_TTL_MS = 7 * 24 * 3600 * 1000; // shorter than tenant sessions

const signAccess = ({ adminId, sessionId, role }) =>
  jwt.sign({ sid: sessionId, role }, config.jwt.platformSecret, {
    subject: adminId,
    expiresIn: '15m',
    audience: 'hms-platform',
    issuer: 'hms',
  });
const verifyAccess = (t) =>
  jwt.verify(t, config.jwt.platformSecret, {
    audience: 'hms-platform',
    issuer: 'hms',
    algorithms: ['HS256'],
  });

async function findAdmin(mobile) {
  const a = await P.PlatformAdmin.findOne({
    where: { mobile },
    attributes: ['id', 'name', 'role', 'status'],
  });
  return a && a.status === 'active' ? a : null;
}

/** Same response whether or not the number is a platform admin (no account enumeration). */
async function requestOtp({ mobile, ip, ua }) {
  const admin = await findAdmin(mobile);
  const generic = { expiresInSeconds: 300, resendAfterSeconds: 60 };
  if (!admin) return generic;
  const r = await auth.requestOtp({ mobile, ip, ua, purpose: PURPOSE });
  return r.devOtp ? { ...generic, devOtp: r.devOtp } : generic;
}

async function verifyOtp({ mobile, otp, ip, ua }) {
  const admin = await findAdmin(mobile);
  const bad = async (reason) => {
    await auth.logLogin({ mobile, event: 'platform_otp_verify', success: false, reason, ip, ua });
    throw new AppError(401, 'OTP_INVALID', 'Invalid or expired OTP');
  };
  if (!admin) return bad('not_admin');
  const res = await sequelize.transaction((transaction) =>
    auth.consumeOtp({ mobile, purpose: PURPOSE, otp, transaction }),
  );
  if (res.err) return bad(res.err);
  return startSession(admin, { ip, ua });
}

async function startSession(admin, { ip, ua }) {
  const sid = crypto.randomUUID();
  const secret = crypto.randomBytes(32).toString('base64url');
  const refreshToken = `${sid}.${secret}`;
  await P.PlatformAdminSession.create({
    id: sid,
    adminId: admin.id,
    refreshHash: auth.sha256(refreshToken),
    refreshExpiresAt: new Date(Date.now() + REFRESH_TTL_MS),
    ip: ip || null,
    userAgent: (ua || '').slice(0, 300),
  });
  await P.PlatformAdmin.update({ lastLoginAt: new Date() }, { where: { id: admin.id } });
  await audit({ adminId: admin.id, action: 'platform.login', ip });
  return {
    accessToken: signAccess({ adminId: admin.id, sessionId: sid, role: admin.role }),
    refreshToken,
    admin: { id: admin.id, name: admin.name, role: admin.role },
  };
}

/** Mobile + password. Same error for unknown number / wrong password / locked; 5 failures lock the account for 15 minutes. */
async function passwordLogin({ username, mobile, password, ip, ua }) {
  const a = await P.PlatformAdmin.findOne({
    where: username ? { username: String(username).trim().toLowerCase() } : { mobile },
    attributes: ['id', 'name', 'role', 'status', 'passwordHash', 'failedLogins', 'lockedUntil'],
  });
  const locked = a?.lockedUntil && new Date(a.lockedUntil) > new Date();
  const ok = pw.verify(password, a?.passwordHash); // always does the hashing work
  if (!a || a.status !== 'active' || !a.passwordHash || locked || !ok) {
    if (a && !locked) {
      // counted under a row lock so parallel guesses cannot dodge the limit
      await platformDb.transaction(async (transaction) => {
        const cur = await P.PlatformAdmin.findByPk(a.id, {
          transaction,
          lock: transaction.LOCK.UPDATE,
        });
        const n = cur.failedLogins + 1;
        await cur.update(
          {
            failedLogins: n,
            lockedUntil: n >= 5 ? new Date(Date.now() + 15 * 60000) : cur.lockedUntil,
          },
          { transaction },
        );
      });
    }
    await auth.logLogin({
      mobile: mobile || username,
      event: 'platform_password',
      success: false,
      reason: !a ? 'not_admin' : locked ? 'locked' : 'bad_password',
      ip,
      ua,
    });
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid username or password');
  }
  await P.PlatformAdmin.update({ failedLogins: 0, lockedUntil: null }, { where: { id: a.id } });
  return startSession(a, { ip, ua });
}

async function refresh({ refreshToken, ip }) {
  const [sid] = refreshToken.split('.');
  if (!/^[0-9a-f-]{36}$/i.test(sid)) throw unauthorized('Invalid refresh token');
  const hash = auth.sha256(refreshToken);
  const out = await platformDb.transaction(async (transaction) => {
    const s = await P.PlatformAdminSession.findOne({
      where: { id: sid },
      include: [
        { model: P.PlatformAdmin, as: 'admin', required: true, attributes: ['status', 'role'] },
      ],
      transaction,
      lock: { level: transaction.LOCK.UPDATE, of: P.PlatformAdminSession },
    });
    if (!s || s.revokedAt || s.admin.status !== 'active') throw unauthorized('Session expired');
    if (s.prevRefreshHash && auth.safeEq(s.prevRefreshHash, hash)) {
      await s.update({ revokedAt: new Date(), revokedReason: 'refresh_reuse' }, { transaction });
      return { reuse: true };
    }
    if (!auth.safeEq(s.refreshHash, hash) || new Date(s.refreshExpiresAt) < new Date())
      throw unauthorized('Session expired');
    const next = `${sid}.${crypto.randomBytes(32).toString('base64url')}`;
    await s.update(
      {
        prevRefreshHash: s.refreshHash,
        refreshHash: auth.sha256(next),
        refreshExpiresAt: new Date(Date.now() + REFRESH_TTL_MS),
        lastSeenAt: new Date(),
        ip: ip || null,
      },
      { transaction },
    );
    return {
      accessToken: signAccess({ adminId: s.adminId, sessionId: sid, role: s.admin.role }),
      refreshToken: next,
    };
  });
  if (out.reuse) throw unauthorized('Session expired');
  return out;
}
const logout = (adminId, sessionId) =>
  P.PlatformAdminSession.update(
    { revokedAt: new Date(), revokedReason: 'logout' },
    { where: { id: sessionId, adminId, revokedAt: null } },
  );

/** Append-only record of every platform action (also used for support access to a tenant). */
const audit = ({ adminId, action, targetType, targetId, organizationId, detail, ip, requestId }) =>
  P.PlatformAuditLog.create({
    adminId,
    action,
    targetType: targetType || null,
    targetId: targetId || null,
    organizationId: organizationId || null,
    detail: detail || null,
    ip: ip || null,
    requestId: requestId || null,
  });

/** Middleware: platform realm only (separate secret + audience; tenant tokens are rejected here and vice-versa). */
async function authenticatePlatform(req, _res, next) {
  try {
    if (!platformDb)
      throw new AppError(503, 'PLATFORM_DISABLED', 'Platform access is not configured');
    const [scheme, token] = (req.headers.authorization || '').split(' ');
    if (scheme !== 'Bearer' || !token) throw unauthorized();
    let p;
    try {
      p = verifyAccess(token);
    } catch {
      throw unauthorized('Invalid or expired token');
    }
    const sess = await P.PlatformAdminSession.findOne({
      where: {
        id: p.sid,
        adminId: p.sub,
        revokedAt: null,
        refreshExpiresAt: { [Op.gt]: new Date() },
      },
      include: [
        {
          model: P.PlatformAdmin,
          as: 'admin',
          required: true,
          where: { status: 'active' },
          attributes: ['id', 'name', 'role'],
        },
      ],
    });
    const row = sess?.admin;
    if (!row) throw unauthorized('Session ended');
    req.platform = { adminId: row.id, name: row.name, role: row.role, sessionId: p.sid };
    next();
  } catch (e) {
    next(e);
  }
}
const requireSuperAdmin = (req, _res, next) =>
  req.platform?.role === 'super_admin' ? next() : next(forbidden('Super admin only'));

module.exports = {
  requestOtp,
  verifyOtp,
  passwordLogin,
  refresh,
  logout,
  audit,
  authenticatePlatform,
  requireSuperAdmin,
};
