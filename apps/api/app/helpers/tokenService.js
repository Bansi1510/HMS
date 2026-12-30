const jwt = require('jsonwebtoken');
const config = require('../../config');

// Access token: identity + active org + session. Permissions are NOT embedded (looked up, cached).
function signAccess({ userId, organizationId, sessionId, authzVersion, expiresIn }) {
  return jwt.sign(
    { oid: organizationId || null, sid: sessionId, av: authzVersion },
    config.jwt.accessSecret,
    {
      subject: userId,
      expiresIn: expiresIn || config.jwt.accessTtl,
      audience: 'hms-tenant',
      issuer: 'hms',
    },
  );
}
function verifyAccess(token) {
  return jwt.verify(token, config.jwt.accessSecret, {
    audience: 'hms-tenant',
    issuer: 'hms',
    algorithms: ['HS256'],
  });
}
module.exports = { signAccess, verifyAccess };
