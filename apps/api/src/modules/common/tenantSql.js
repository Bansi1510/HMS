// Shared helpers for tenant-scoped raw SQL services. Every statement still carries organization_id explicitly (RLS is the second layer).
const { QueryTypes } = require('sequelize');
const { sequelize } = require('../../db/models');
const auditService = require('../../services/auditService');
const { conflict, notFound, forbidden } = require('../../utils/errors');

// Arrays are passed as Postgres array literals ('{a,b}') so they bind to one ::uuid[] parameter.
const pg = (r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, Array.isArray(v) ? `{${v.join(',')}}` : v]));
const sel = (ctx, sql, r = {}) => sequelize.query(sql, { replacements: { o: ctx.organizationId, ...pg(r) }, type: QueryTypes.SELECT, transaction: ctx.transaction });
const run = (ctx, sql, r = {}) => sequelize.query(sql, { replacements: { o: ctx.organizationId, ...pg(r) }, transaction: ctx.transaction });
const one = async (ctx, sql, r) => (await sel(ctx, sql, r))[0];
const countOf = async (ctx, sql, r) => (await one(ctx, sql, r)).n;
const page = (q) => { const limit = Math.min(Math.max(Number(q.limit) || 20, 1), 100); const p = Math.max(Number(q.page) || 1, 1); return { limit, off: (p - 1) * limit, page: p }; };
const like = (q) => (q ? `%${String(q).replace(/[%_\\]/g, '\\$&')}%` : null);
const unique = async (fn, msg) => { try { return await fn(); } catch (e) { if (e.name === 'SequelizeUniqueConstraintError') throw conflict(msg); throw e; } };
/** General audit trail (audit_logs): who changed what, with a before/after diff. */
const audit = (ctx, action, entity, entityId, before, after) => auditService.record(ctx, { action: `${entity}.${action}`, entity, entityId, diff: { before: before || null, after: after || null } });
// Hostel scoping: a role can be held org-wide or for specific hostels (user_roles.hostel_id).
/** null => every hostel; otherwise the hostel ids the actor holds `key` for. */
const scopeOf = (perms, key) => (perms.orgWide.has(key) || perms.isOwner ? null : perms.hostelIdsFor(key));
const needHostel = (perms, key, hostelId) => { if (!perms.can(key, { hostelId })) throw forbidden('You do not have permission for this hostel'); };
async function softDelete(ctx, table, id, extra = '') {
  const [rows] = await run(ctx, `UPDATE ${table} SET deleted_at = now() WHERE organization_id=:o AND id=:id AND deleted_at IS NULL ${extra} RETURNING id`, { id });
  if (!rows.length) throw notFound('Not found');
}
module.exports = { sel, run, one, countOf, page, like, unique, audit, scopeOf, needHostel, softDelete, sequelize };
