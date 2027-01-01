const { assertNoDependents } = require('../../helpers/dependents');
const { FeeStructure, FeeCategory, RoomType, Hostel } = require('../../db/models');
const { notFound, unprocessable } = require('../../../utils/lib/errors');
const { page, audit, scopeOf } = require('../../helpers/tenantSql');
const { clean, inScope, Op } = require('../../helpers/query');
const { t, needRow, hostelMap } = require('./finance.common');

const dto = (s, extra = {}) => ({
  id: s.id,
  category_id: s.categoryId,
  hostel_id: s.hostelId,
  room_type_id: s.roomTypeId,
  amount: s.amount,
  frequency: s.frequency,
  status: s.status,
  created_at: s.created_at,
  ...extra,
});
async function names(ctx, rows) {
  const cats = await FeeCategory.findAll({
    where: { organizationId: ctx.organizationId, id: { [Op.in]: rows.map((r) => r.categoryId) } },
    attributes: ['id', 'name'],
    paranoid: false,
    ...t(ctx),
  });
  const rts = await RoomType.findAll({
    where: {
      organizationId: ctx.organizationId,
      id: { [Op.in]: rows.map((r) => r.roomTypeId).filter(Boolean) },
    },
    attributes: ['id', 'name'],
    paranoid: false,
    ...t(ctx),
  });
  const hs = await hostelMap(
    ctx,
    rows.map((r) => r.hostelId),
  );
  const c = new Map(cats.map((x) => [x.id, x.name]));
  const r = new Map(rts.map((x) => [x.id, x.name]));
  return (s) =>
    dto(s, {
      category_name: c.get(s.categoryId),
      room_type_name: r.get(s.roomTypeId) || null,
      hostel_name: hs.get(s.hostelId) || null,
    });
}
async function list(ctx, perms, q) {
  const { limit, off, page: p } = page(q);
  const where = clean({
    organizationId: ctx.organizationId,
    hostelId: q.hostelId || undefined,
    status: q.status || undefined,
  });
  const ids = scopeOf(perms, 'fee_structure.view');
  // hostel-scoped roles see their hostels' structures plus the organization-wide ones (hostel_id NULL)
  if (ids) where[Op.and] = [{ [Op.or]: [{ hostelId: null }, { hostelId: inScope(ids) }] }];
  const { rows, count } = await FeeStructure.findAndCountAll({
    where,
    order: [['created_at', 'DESC']],
    limit,
    offset: off,
    ...t(ctx),
  });
  const f = await names(ctx, rows);
  return { rows: rows.map(f), meta: { page: p, limit, total: count } };
}
async function check(ctx, d) {
  if (
    d.categoryId &&
    !(await FeeCategory.count({
      where: { id: d.categoryId, organizationId: ctx.organizationId },
      ...t(ctx),
    }))
  )
    throw unprocessable('Unknown fee category');
  if (
    d.hostelId &&
    !(await Hostel.count({
      where: { id: d.hostelId, organizationId: ctx.organizationId },
      ...t(ctx),
    }))
  )
    throw unprocessable('Unknown hostel');
  if (
    d.roomTypeId &&
    !(await RoomType.count({
      where: { id: d.roomTypeId, organizationId: ctx.organizationId },
      ...t(ctx),
    }))
  )
    throw unprocessable('Unknown room type');
}
const must = async (ctx, id) => {
  const s = await FeeStructure.findOne({
    where: { id, organizationId: ctx.organizationId },
    ...t(ctx),
  });
  if (!s) throw notFound('Fee structure not found');
  return s;
};
async function create(ctx, perms, d) {
  needRow(perms, 'fee_structure.add', d.hostelId);
  await check(ctx, d);
  const s = await FeeStructure.create(
    { organizationId: ctx.organizationId, ...d, createdBy: ctx.userId },
    t(ctx),
  );
  await audit(ctx, 'create', 'fee_structure', s.id, null, d);
  return (await names(ctx, [s]))(s);
}
async function update(ctx, perms, id, d) {
  const s = await must(ctx, id);
  needRow(perms, 'fee_structure.edit', s.hostelId);
  await check(ctx, d);
  const before = dto(s);
  await s.update(d, t(ctx));
  await audit(ctx, 'update', 'fee_structure', id, before, d);
  return (await names(ctx, [s]))(s);
}
async function remove(ctx, perms, id) {
  const s = await must(ctx, id);
  needRow(perms, 'fee_structure.delete', s.hostelId);
  await assertNoDependents(ctx, 'fee_structure', id);
  await s.destroy(t(ctx));
  await audit(ctx, 'delete', 'fee_structure', id, dto(s), null);
  return { id };
}
module.exports = { list, create, update, remove };
