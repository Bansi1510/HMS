// Activity log of ONE organization (hostel account). Rows are filtered by organization_id and protected by RLS,
// so a hostel never sees another hostel's history. Super Admin support sessions are flagged.
const { AuditLog, User } = require('../../db/models');
const { page, like } = require('../../helpers/tenantSql');
const { clean, Op } = require('../../helpers/query');
const { t, addDays } = require('../attendance/attendance.common');

async function list(ctx, q) {
  const { limit, off, page: p } = page(q);
  const where = clean({
    organizationId: ctx.organizationId,
    entity: q.entity || undefined,
    action: q.action || undefined,
  });
  const and = [];
  if (q.from) and.push({ created_at: { [Op.gte]: `${q.from}T00:00:00.000Z` } });
  if (q.to) and.push({ created_at: { [Op.lt]: `${addDays(q.to, 1)}T00:00:00.000Z` } });
  const l = like(q.q);
  if (l) and.push({ [Op.or]: [{ action: { [Op.iLike]: l } }, { entity: { [Op.iLike]: l } }] });
  if (and.length) where[Op.and] = and;
  const { rows, count } = await AuditLog.findAndCountAll({
    where,
    order: [['created_at', 'DESC']],
    limit,
    offset: off,
    ...t(ctx),
  });
  const ids = [...new Set(rows.map((r) => r.actorUserId).filter(Boolean))];
  const users = ids.length
    ? await User.findAll({ where: { id: ids }, attributes: ['id', 'name', 'mobile'], ...t(ctx) })
    : [];
  const by = new Map(users.map((u) => [u.id, u]));
  return {
    rows: rows.map((r) => {
      const u = by.get(r.actorUserId);
      return {
        id: r.id,
        created_at: r.created_at,
        action: r.action,
        entity: r.entity,
        entity_id: r.entityId,
        actor: u ? u.name || u.mobile : null,
        support_session: !!r.diff?.impersonatedBy,
        diff: r.diff,
        ip: r.ip,
      };
    }),
    meta: { page: p, limit, total: count },
  };
}

/** Distinct entity / action names of this organization, for the filter dropdowns. */
async function facets(ctx) {
  const rows = await AuditLog.findAll({
    attributes: ['entity', 'action'],
    where: { organizationId: ctx.organizationId },
    group: ['entity', 'action'],
    raw: true,
    ...t(ctx),
  });
  return {
    entities: [...new Set(rows.map((r) => r.entity).filter(Boolean))].sort(),
    actions: [...new Set(rows.map((r) => r.action).filter(Boolean))].sort(),
  };
}
module.exports = { list, facets };
