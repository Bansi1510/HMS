const { isRegistered } = require('@hms/shared');
const { withTenant } = require('../db/tenant');
const { getPermissions } = require('../helpers/permissionService');
const { forbidden } = require('../../utils/lib/errors');

/**
 * requirePermission('student.view', { hostelId: req => req.params.hostelId, anyScope: false })
 * Refuses to even build the route if the key isn't a registered backend policy.
 */
module.exports = function requirePermission(key, opts = {}) {
  if (!isRegistered(key))
    throw new Error(`requirePermission: "${key}" is not a registered backend policy`);
  return async (req, _res, next) => {
    try {
      if (!req.tenant) throw forbidden();
      const perms = await withTenant(req.tenant, (ctx) => getPermissions(req.tenant, ctx));
      const hostelId = opts.hostelId ? opts.hostelId(req) : undefined;
      if (!perms.can(key, { hostelId, anyScope: opts.anyScope }))
        throw forbidden('You do not have permission to perform this action');
      req.permissions = perms;
      next();
    } catch (e) {
      next(e);
    }
  };
};
