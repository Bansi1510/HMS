const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const { QueryTypes } = require('sequelize');
const config = require('../../config');
const { platformDb } = require('../../db/platform');
const { sequelize } = require('../../db');
const auth = require('../auth/auth.service');
const { sendSms } = require('../../services/sms');
const { AppError, unauthorized, forbidden } = require('../../utils/errors');

const PURPOSE = 'platform_login';
const REFRESH_TTL_MS = 7 * 24 * 3600 * 1000; // shorter than tenant sessions
const q = (sql, replacements, opts = {}) => platformDb.query(sql, { replacements, type: QueryTypes.SELECT, ...opts });

const signAccess = ({ adminId, sessionId, role }) =>
  jwt.sign({ sid: sessionId, role }, config.jwt.platformSecret, { subject: adminId, expiresIn: '15m', audience: 'hms-platform', issuer: 'hms' });
const verifyAccess = (t) => jwt.verify(t, config.jwt.platformSecret, { audience: 'hms-platform', issuer: 'hms', algorithms: ['HS256'] });

async function findAdmin(mobile) {
  const [a] = await q("SELECT id, name, role, status FROM platform_admins WHERE mobile=:mobile", { mobile });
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
  const bad = async (reason) => { await auth.logLogin({ mobile, event: 'platform_otp_verify', success: false, reason, ip, ua }); throw new AppError(401, 'OTP_INVALID', 'Invalid or expired OTP'); };
  if (!admin) return bad('not_admin');
  const res = await sequelize.transaction((transaction) => auth.consumeOtp({ mobile, purpose: PURPOSE, otp, transaction }));
  if (res.err) return bad(res.err);
  const sid = crypto.randomUUID(); const secret = crypto.randomBytes(32).toString('base64url');
  const refreshToken = `${sid}.${secret}`;
  await platformDb.query(
    'INSERT INTO platform_admin_sessions (id, admin_id, refresh_hash, refresh_expires_at, ip, user_agent) VALUES (:sid,:aid,:h,:exp,:ip,:ua)',
    { replacements: { sid, aid: admin.id, h: auth.sha256(refreshToken), exp: new Date(Date.now() + REFRESH_TTL_MS), ip: ip || null, ua: (ua || '').slice(0, 300) } });
  await platformDb.query('UPDATE platform_admins SET last_login_at = now() WHERE id=:id', { replacements: { id: admin.id } });
  await audit({ adminId: admin.id, action: 'platform.login', ip });
  return { accessToken: signAccess({ adminId: admin.id, sessionId: sid, role: admin.role }), refreshToken, admin: { id: admin.id, name: admin.name, role: admin.role } };
}

async function refresh({ refreshToken, ip }) {
  const [sid] = refreshToken.split('.');
  if (!/^[0-9a-f-]{36}$/i.test(sid)) throw unauthorized('Invalid refresh token');
  const hash = auth.sha256(refreshToken);
  const out = await platformDb.transaction(async (transaction) => {
    const [s] = await q('SELECT s.*, a.status admin_status, a.role FROM platform_admin_sessions s JOIN platform_admins a ON a.id = s.admin_id WHERE s.id=:sid FOR UPDATE OF s', { sid }, { transaction });
    if (!s || s.revoked_at || s.admin_status !== 'active') throw unauthorized('Session expired');
    if (s.prev_refresh_hash && auth.safeEq(s.prev_refresh_hash, hash)) {
      await platformDb.query("UPDATE platform_admin_sessions SET revoked_at=now(), revoked_reason='refresh_reuse' WHERE id=:sid", { replacements: { sid }, transaction });
      return { reuse: true };
    }
    if (!auth.safeEq(s.refresh_hash, hash) || new Date(s.refresh_expires_at) < new Date()) throw unauthorized('Session expired');
    const next = `${sid}.${crypto.randomBytes(32).toString('base64url')}`;
    await platformDb.query('UPDATE platform_admin_sessions SET prev_refresh_hash=refresh_hash, refresh_hash=:h, refresh_expires_at=:exp, last_seen_at=now(), ip=:ip WHERE id=:sid',
      { replacements: { h: auth.sha256(next), exp: new Date(Date.now() + REFRESH_TTL_MS), ip: ip || null, sid }, transaction });
    return { accessToken: signAccess({ adminId: s.admin_id, sessionId: sid, role: s.role }), refreshToken: next };
  });
  if (out.reuse) throw unauthorized('Session expired');
  return out;
}
const logout = (adminId, sessionId) => platformDb.query("UPDATE platform_admin_sessions SET revoked_at=now(), revoked_reason='logout' WHERE id=:sessionId AND admin_id=:adminId AND revoked_at IS NULL", { replacements: { adminId, sessionId } });

/** Append-only record of every platform action (also used for support access to a tenant). */
const audit = ({ adminId, action, targetType, targetId, organizationId, detail, ip, requestId }) =>
  platformDb.query('INSERT INTO platform_audit_logs (admin_id, action, target_type, target_id, organization_id, detail, ip, request_id) VALUES (:adminId,:action,:targetType,:targetId,:organizationId,:detail,:ip,:requestId)',
    { replacements: { adminId, action, targetType: targetType || null, targetId: targetId || null, organizationId: organizationId || null, detail: detail ? JSON.stringify(detail) : null, ip: ip || null, requestId: requestId || null } });

/** Middleware: platform realm only (separate secret + audience; tenant tokens are rejected here and vice-versa). */
async function authenticatePlatform(req, _res, next) {
  try {
    if (!platformDb) throw new AppError(503, 'PLATFORM_DISABLED', 'Platform access is not configured');
    const [scheme, token] = (req.headers.authorization || '').split(' ');
    if (scheme !== 'Bearer' || !token) throw unauthorized();
    let p; try { p = verifyAccess(token); } catch { throw unauthorized('Invalid or expired token'); }
    const [row] = await q("SELECT a.id, a.name, a.role FROM platform_admin_sessions s JOIN platform_admins a ON a.id = s.admin_id WHERE s.id=:sid AND s.admin_id=:aid AND s.revoked_at IS NULL AND s.refresh_expires_at > now() AND a.status='active'", { sid: p.sid, aid: p.sub });
    if (!row) throw unauthorized('Session ended');
    req.platform = { adminId: row.id, name: row.name, role: row.role, sessionId: p.sid };
    next();
  } catch (e) { next(e); }
}
const requireSuperAdmin = (req, _res, next) => (req.platform?.role === 'super_admin' ? next() : next(forbidden('Super admin only')));

module.exports = { requestOtp, verifyOtp, refresh, logout, audit, authenticatePlatform, requireSuperAdmin, q };
