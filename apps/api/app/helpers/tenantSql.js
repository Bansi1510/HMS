// Shared helpers for tenant-scoped services (paging, search, hostel scoping, audit). No SQL here: all data access goes through the Sequelize models.
const auditService = require('./auditService');
const { conflict, forbidden } = require('../../utils/lib/errors');

const page = (q) => {
  const limit = Math.min(Math.max(Number(q.limit) || 20, 1), 100);
  const p = Math.max(Number(q.page) || 1, 1);
  return { limit, off: (p - 1) * limit, page: p };
};
const like = (q) => (q ? `%${String(q).replace(/[%_\\]/g, '\\$&')}%` : null);
const unique = async (fn, msg) => {
  try {
    return await fn();
  } catch (e) {
    if (e.name === 'SequelizeUniqueConstraintError') throw conflict(msg);
    throw e;
  }
};
/** General audit trail (audit_logs): who changed what, with a before/after diff. */
const audit = (ctx, action, entity, entityId, before, after) =>
  auditService.record(ctx, {
    action: `${entity}.${action}`,
    entity,
    entityId,
    diff: { before: before || null, after: after || null },
  });
// Hostel scoping: a role can be held org-wide or for specific hostels (user_roles.hostel_id).
/** null => every hostel; otherwise the hostel ids the actor holds `key` for. */
const scopeOf = (perms, key) =>
  perms.orgWide.has(key) || perms.isOwner ? null : perms.hostelIdsFor(key);
const needHostel = (perms, key, hostelId) => {
  if (!perms.can(key, { hostelId })) throw forbidden('You do not have permission for this hostel');
};
module.exports = { page, like, unique, audit, scopeOf, needHostel };
