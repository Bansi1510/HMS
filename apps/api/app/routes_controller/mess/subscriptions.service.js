const { MessSubscription, MessPlan } = require('../../db/models');
const { notFound, unprocessable } = require('../../../utils/lib/errors');
const { page, audit, scopeOf, needHostel, unique } = require('../../helpers/tenantSql');
const { clean, inScope, Op } = require('../../helpers/query');
const {
  t,
  lockRow,
  today,
  studentMap,
  hostelMap,
  studentIdsLike,
} = require('../attendance/attendance.common');

const planMap = async (ctx, ids) => {
  const list = [...new Set(ids)];
  if (!list.length) return new Map();
  const rows = await MessPlan.findAll({
    where: { organizationId: ctx.organizationId, id: { [Op.in]: list } },
    paranoid: false,
    ...t(ctx),
  });
  return new Map(rows.map((p) => [p.id, p]));
};
const dto = (s, sm, hm, pm) => ({
  id: s.id,
  student_id: s.studentId,
  student_name: sm.get(s.studentId)?.fullName || null,
  admission_no: sm.get(s.studentId)?.admissionNo || null,
  hostel_id: s.hostelId,
  hostel_name: hm.get(s.hostelId) || null,
  plan_id: s.planId,
  plan_name: pm.get(s.planId)?.name || null,
  monthly_price: pm.get(s.planId)?.monthlyPrice || null,
  from_date: s.fromDate,
  to_date: s.toDate,
  status: s.status,
});
async function decorate(ctx, rows) {
  const [sm, hm, pm] = await Promise.all([
    studentMap(
      ctx,
      rows.map((r) => r.studentId),
    ),
    hostelMap(
      ctx,
      rows.map((r) => r.hostelId),
    ),
    planMap(
      ctx,
      rows.map((r) => r.planId),
    ),
  ]);
  return rows.map((r) => dto(r, sm, hm, pm));
}
async function list(ctx, perms, q) {
  const { limit, off, page: p } = page(q);
  const where = clean({
    organizationId: ctx.organizationId,
    hostelId: q.hostelId || undefined,
    planId: q.planId || undefined,
    status: ['active', 'paused', 'ended'].includes(q.status) ? q.status : undefined,
  });
  const and = [];
  const ids = scopeOf(perms, 'mess_subscription.view');
  if (ids) and.push({ hostelId: inScope(ids) });
  if (q.q) {
    const sids = await studentIdsLike(ctx, `%${String(q.q).replace(/[%_\\]/g, '\\$&')}%`);
    and.push({ studentId: inScope(sids) });
  }
  if (and.length) where[Op.and] = and;
  const { rows, count } = await MessSubscription.findAndCountAll({
    where,
    order: [['created_at', 'DESC']],
    limit,
    offset: off,
    ...t(ctx),
  });
  return { rows: await decorate(ctx, rows), meta: { page: p, limit, total: count } };
}
async function usablePlan(ctx, planId, hostelId) {
  const plan = await MessPlan.findOne({
    where: { id: planId, organizationId: ctx.organizationId },
    ...t(ctx),
  });
  if (!plan || plan.hostelId !== hostelId) throw unprocessable('Unknown mess plan for this hostel');
  if (!plan.isActive) throw unprocessable('This mess plan is not active');
  return plan;
}
async function create(ctx, perms, d) {
  const s = (await studentMap(ctx, [d.studentId])).get(d.studentId);
  if (!s || s.status !== 'active' || !s.hostelId)
    throw unprocessable('Only an active student with a hostel can join the mess');
  needHostel(perms, 'mess_subscription.add', s.hostelId);
  await usablePlan(ctx, d.planId, s.hostelId);
  const sub = await unique(
    () =>
      MessSubscription.create(
        {
          organizationId: ctx.organizationId,
          hostelId: s.hostelId,
          studentId: d.studentId,
          planId: d.planId,
          fromDate: d.fromDate || today(),
          status: 'active',
          createdBy: ctx.userId,
        },
        t(ctx),
      ),
    'This student already has a running mess subscription',
  );
  await audit(ctx, 'create', 'mess_subscription', sub.id, null, d);
  return (await decorate(ctx, [sub]))[0];
}
async function update(ctx, perms, id, d) {
  const sub = await MessSubscription.findOne({
    where: { id, organizationId: ctx.organizationId },
    ...lockRow(ctx),
  });
  if (!sub) throw notFound('Mess subscription not found');
  needHostel(perms, 'mess_subscription.edit', sub.hostelId);
  if (sub.status === 'ended') throw unprocessable('An ended subscription cannot be changed');
  const before = (await decorate(ctx, [sub]))[0];
  const patch = {};
  if (d.planId && d.planId !== sub.planId) {
    await usablePlan(ctx, d.planId, sub.hostelId);
    patch.planId = d.planId;
  }
  if (d.status && d.status !== sub.status) {
    patch.status = d.status;
    if (d.status === 'ended') {
      patch.toDate = d.toDate || today();
      if (patch.toDate < sub.fromDate)
        throw unprocessable('End date cannot be before the start date');
    }
  }
  if (Object.keys(patch).length) await sub.update(patch, t(ctx));
  await audit(ctx, 'update', 'mess_subscription', id, before, d);
  return (await decorate(ctx, [sub]))[0];
}
module.exports = { list, create, update };
