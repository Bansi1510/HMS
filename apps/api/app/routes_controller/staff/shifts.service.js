const { assertNoDependents } = require('../../helpers/dependents');
const { Shift, StaffMember } = require('../../db/models');
const { notFound, unprocessable } = require('../../../utils/lib/errors');
const { page, like, audit, scopeOf, needHostel, unique } = require('../../helpers/tenantSql');
const { clean, inScope, Op, destroyRow } = require('../../helpers/query');
const { t, lockRow, hostelMap, mustHostel } = require('../attendance/attendance.common');

const hm5 = (v) => String(v).slice(0, 5);
const dto = (s, hm) => ({
  id: s.id,
  hostel_id: s.hostelId,
  hostel_name: hm?.get(s.hostelId) || null,
  name: s.name,
  start_time: hm5(s.startTime),
  end_time: hm5(s.endTime),
  is_active: s.isActive,
});
const decorate = async (ctx, rows) => {
  const hm = await hostelMap(
    ctx,
    rows.map((r) => r.hostelId),
  );
  return rows.map((r) => dto(r, hm));
};
async function list(ctx, perms, q) {
  const { limit, off, page: p } = page(q);
  const where = clean({ organizationId: ctx.organizationId, hostelId: q.hostelId || undefined });
  const and = [];
  const ids = scopeOf(perms, 'shift.view');
  if (ids) and.push({ hostelId: inScope(ids) });
  const l = like(q.q);
  if (l) and.push({ name: { [Op.iLike]: l } });
  if (and.length) where[Op.and] = and;
  const { rows, count } = await Shift.findAndCountAll({
    where,
    order: [
      ['startTime', 'ASC'],
      ['name', 'ASC'],
    ],
    limit,
    offset: off,
    ...t(ctx),
  });
  return { rows: await decorate(ctx, rows), meta: { page: p, limit, total: count } };
}
async function must(ctx, id, lock) {
  const s = await Shift.findOne({
    where: { id, organizationId: ctx.organizationId },
    ...(lock ? lockRow(ctx) : t(ctx)),
  });
  if (!s) throw notFound('Shift not found');
  return s;
}
const dup = 'A shift with this name already exists in the hostel';
async function create(ctx, perms, d) {
  needHostel(perms, 'shift.add', d.hostelId);
  await mustHostel(ctx, d.hostelId);
  if (d.startTime === d.endTime) throw unprocessable('Start and end time must differ');
  const s = await unique(
    () =>
      Shift.create(
        {
          organizationId: ctx.organizationId,
          hostelId: d.hostelId,
          name: d.name,
          startTime: d.startTime,
          endTime: d.endTime,
          isActive: true,
          createdBy: ctx.userId,
        },
        t(ctx),
      ),
    dup,
  );
  await audit(ctx, 'create', 'shift', s.id, null, d);
  return (await decorate(ctx, [s]))[0];
}
async function update(ctx, perms, id, d) {
  const s = await must(ctx, id, true);
  needHostel(perms, 'shift.edit', s.hostelId);
  const start = d.startTime || hm5(s.startTime);
  const end = d.endTime || hm5(s.endTime);
  if (start === end) throw unprocessable('Start and end time must differ');
  const before = (await decorate(ctx, [s]))[0];
  await unique(() => s.update(clean(d), t(ctx)), dup);
  await audit(ctx, 'update', 'shift', id, before, d);
  return (await decorate(ctx, [s]))[0];
}
async function remove(ctx, perms, id) {
  const s = await must(ctx, id, true);
  needHostel(perms, 'shift.delete', s.hostelId);
  await assertNoDependents(ctx, 'shift', id, s.name);
  await destroyRow(ctx, Shift, id, 'Shift not found');
  await audit(ctx, 'delete', 'shift', id, { name: s.name }, null);
  return { id };
}
module.exports = { list, create, update, remove };
