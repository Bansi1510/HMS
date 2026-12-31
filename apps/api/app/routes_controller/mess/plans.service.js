const { MessPlan, MessSubscription } = require('../../db/models');
const { notFound, unprocessable } = require('../../../utils/lib/errors');
const { page, like, audit, scopeOf, needHostel, unique } = require('../../helpers/tenantSql');
const { clean, inScope, Op, destroyRow, countBy } = require('../../helpers/query');
const { t, lockRow, hostelMap, mustHostel } = require('../attendance/attendance.common');

const RUNNING = { [Op.in]: ['active', 'paused'] };
const dto = (p, hm, subs) => ({
  id: p.id,
  hostel_id: p.hostelId,
  hostel_name: hm?.get(p.hostelId) || null,
  name: p.name,
  description: p.description,
  has_breakfast: p.hasBreakfast,
  has_lunch: p.hasLunch,
  has_snacks: p.hasSnacks,
  has_dinner: p.hasDinner,
  monthly_price: p.monthlyPrice,
  is_active: p.isActive,
  subscribers: subs ? subs[p.id] || 0 : undefined,
});
async function decorate(ctx, rows) {
  const hm = await hostelMap(
    ctx,
    rows.map((r) => r.hostelId),
  );
  const subs = await countBy(
    MessSubscription,
    { organizationId: ctx.organizationId, status: RUNNING },
    'plan_id',
    ctx,
  );
  return rows.map((r) => dto(r, hm, subs));
}
async function list(ctx, perms, q) {
  const { limit, off, page: p } = page(q);
  const where = clean({
    organizationId: ctx.organizationId,
    hostelId: q.hostelId || undefined,
    isActive: q.active === 'true' ? true : q.active === 'false' ? false : undefined,
  });
  const ids = scopeOf(perms, 'mess_plan.view');
  const and = [];
  if (ids) and.push({ hostelId: inScope(ids) });
  const l = like(q.q);
  if (l) and.push({ name: { [Op.iLike]: l } });
  if (and.length) where[Op.and] = and;
  const { rows, count } = await MessPlan.findAndCountAll({
    where,
    order: [['name', 'ASC']],
    limit,
    offset: off,
    ...t(ctx),
  });
  return { rows: await decorate(ctx, rows), meta: { page: p, limit, total: count } };
}
const must = async (ctx, id, lock) => {
  const p = await MessPlan.findOne({
    where: { id, organizationId: ctx.organizationId },
    ...(lock ? lockRow(ctx) : t(ctx)),
  });
  if (!p) throw notFound('Mess plan not found');
  return p;
};
const hasMeal = (o) => o.hasBreakfast || o.hasLunch || o.hasSnacks || o.hasDinner;
async function create(ctx, perms, d) {
  needHostel(perms, 'mess_plan.add', d.hostelId);
  await mustHostel(ctx, d.hostelId);
  const v = {
    hasBreakfast: d.hasBreakfast ?? true,
    hasLunch: d.hasLunch ?? true,
    hasSnacks: d.hasSnacks ?? false,
    hasDinner: d.hasDinner ?? true,
  };
  if (!hasMeal(v)) throw unprocessable('A plan must include at least one meal');
  const p = await unique(
    () =>
      MessPlan.create(
        {
          organizationId: ctx.organizationId,
          hostelId: d.hostelId,
          name: d.name,
          description: d.description || null,
          ...v,
          monthlyPrice: d.monthlyPrice,
          isActive: true,
          createdBy: ctx.userId,
        },
        t(ctx),
      ),
    'A plan with this name already exists in the hostel',
  );
  await audit(ctx, 'create', 'mess_plan', p.id, null, d);
  return (await decorate(ctx, [p]))[0];
}
async function update(ctx, perms, id, d) {
  const p = await must(ctx, id, true);
  needHostel(perms, 'mess_plan.edit', p.hostelId);
  const next = { ...p.get(), ...clean({ ...d, description: undefined }) };
  if (!hasMeal(next)) throw unprocessable('A plan must include at least one meal');
  const before = (await decorate(ctx, [p]))[0];
  await unique(
    () =>
      p.update(
        { ...clean(d), ...(d.description !== undefined ? { description: d.description } : {}) },
        t(ctx),
      ),
    'A plan with this name already exists in the hostel',
  );
  await audit(ctx, 'update', 'mess_plan', id, before, d);
  return (await decorate(ctx, [p]))[0];
}
async function remove(ctx, perms, id) {
  const p = await must(ctx, id, true);
  needHostel(perms, 'mess_plan.delete', p.hostelId);
  const n = await MessSubscription.count({
    where: { organizationId: ctx.organizationId, planId: id, status: RUNNING },
    ...t(ctx),
  });
  if (n)
    throw unprocessable(
      'Students are still subscribed to this plan; end their subscriptions first',
    );
  await destroyRow(ctx, MessPlan, id, 'Mess plan not found');
  await audit(ctx, 'delete', 'mess_plan', id, { name: p.name }, null);
  return { id };
}
module.exports = { list, create, update, remove, must };
