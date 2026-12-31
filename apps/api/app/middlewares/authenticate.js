const { verifyAccess } = require('../helpers/tokenService');
const { unauthorized } = require('../../utils/lib/errors');
const authService = require('../routes_controller/auth/auth.service');

module.exports = async function authenticate(req, _res, next) {
  try {
    const [scheme, token] = (req.headers.authorization || '').split(' ');
    if (scheme !== 'Bearer' || !token) throw unauthorized();
    let p;
    try {
      p = verifyAccess(token);
    } catch {
      throw unauthorized('Invalid or expired token');
    }
    // Revoked/expired session or blocked user => reject immediately (logout takes effect at once).
    const live = await authService.assertSessionActive(p.sid, p.sub);
    if (!live) throw unauthorized('Session ended');
    req.auth = {
      userId: p.sub,
      organizationId: p.oid,
      sessionId: p.sid,
      authzVersion: p.av,
      impersonatedBy: live.impersonatedBy,
      mustChangePassword: live.mustChangePassword,
    };
    next();
  } catch (e) {
    next(e);
  }
};
