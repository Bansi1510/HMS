const { LeaveRequest } = require('../../db/models');
const { notFound, unprocessable, forbidden } = require('../../../utils/lib/errors');
const { page, like, audit, scopeOf, needHostel } = require('../../helpers/tenantSql');
const { clean, inScope, Op } = require('../../helpers/query');
const {
  t,
  lockRow,
  today,
  addDays,
  daysBetween,
  studentMap,
  hostelMap,
  studentIdsLike,
  mustHostel,
} = require('./attendance.common');

const MAX_DAYS = 180;
const BACKDATE_DAYS = 7;
const dto = (l, sm, hm) => ({
  id: l.id,
  student_id: l.studentId,
  student_name: sm?.get(l.studentId)?.fullName || null,
  admission_no: sm?.get(l.studentId)?.admissionNo || null,
  hostel_id: l.hostelId,
  hostel_name: hm?.get(l.hostelId) || null,
  leave_type: l.leaveType,
  from_date: l.fromDate,
  to_date: l.toDate,
  days: daysBetween(l.fromDate, l.toDate),
  reason: l.reason,
  destination: l.destination,
  status: l.status,
  decided_at: l.decidedAt,
  decision_note: l.decisionNote,
  created_by: l.createdBy,
  created_at: l.created_at,
});
async function decorate(ctx, rows) {
  const sm = await studentMap(
    ctx,
    rows.map((r) => r.studentId),
  );
  const hm = await hostelMap(
    ctx,
    rows.map((r) => r.hostelId),
  );
  return rows.map((r) => dto(r, sm, hm));
}
async function list(ctx, perms, q) {
  const { limit, off, page: p } = page(q);
  const where = clean({
    organizationId: ctx.organizationId,
    studentId: q.studentId || undefined,
    status: ['pending', 'approved', 'rejected', 'cancelled'].includes(q.status)
      ? q.status
      : undefined,
  });
  const and = [];
  const ids = scopeOf(perms, 'leave.view');
  if (q.hostelId) and.push({ hostelId: q.hostelId });
  if (ids) and.push({ hostelId: inScope(ids) });
  if (q.from) and.push({ toDate: { [Op.gte]: q.from } });
  if (q.to) and.push({ fromDate: { [Op.lte]: q.to } });
  const l = like(q.q);
  if (l) {
    const ids2 = await studentIdsLike(ctx, l);
    and.push({ [Op.or]: [{ studentId: inScope(ids2) }, { reason: { [Op.iLike]: l } }] });
  }
  if (and.length) where[Op.and] = and;
  const { rows, count } = await LeaveRequest.findAndCountAll({
    where,
    order: [
      ['from_date', 'DESC'],
      ['created_at', 'DESC'],
    ],
    limit,
    offset: off,
    ...t(ctx),
  });
  return { rows: await decorate(ctx, rows), meta: { page: p, limit, total: count } };
}
const must = async (ctx, id, lock) => {
  const l = await LeaveRequest.findOne({
    where: { id, organizationId: ctx.organizationId },
    ...(lock ? lockRow(ctx) : t(ctx)),
  });
  if (!l) throw notFound('Leave request not found');
  return l;
};
function checkDates(from, to) {
  if (to < from) throw unprocessable('"To" date must not be before "from" date');
  if (daysBetween(from, to) > MAX_DAYS)
    throw unprocessable(`A leave can be at most ${MAX_DAYS} days`);
  if (from < addDays(today(), -BACKDATE_DAYS))
    throw unprocessable(`A leave cannot start more than ${BACKDATE_DAYS} days in the past`);
}
/** A student may not have two live (pending/approved) leaves that overlap. */
async function assertNoOverlap(ctx, studentId, from, to, exceptId) {
  const n = await LeaveRequest.count({
    where: {
      organizationId: ctx.organizationId,
      studentId,
      status: { [Op.in]: ['pending', 'approved'] },
      fromDate: { [Op.lte]: to },
      toDate: { [Op.gte]: from },
      ...(exceptId ? { id: { [Op.ne]: exceptId } } : {}),
    },
    ...t(ctx),
  });
  if (n) throw unprocessable('This student already has a pending or approved leave in those dates');
}
async function create(ctx, perms, d) {
  const s = (await studentMap(ctx, [d.studentId])).get(d.studentId);
  if (!s || s.status !== 'active' || !s.hostelId)
    throw unprocessable('Leave can only be requested for an active student with a hostel');
  needHostel(perms, 'leave.add', s.hostelId);
  await mustHostel(ctx, s.hostelId);
  checkDates(d.fromDate, d.toDate);
  await assertNoOverlap(ctx, d.studentId, d.fromDate, d.toDate);
  const l = await LeaveRequest.create(
    {
      organizationId: ctx.organizationId,
      hostelId: s.hostelId,
      studentId: d.studentId,
      leaveType: d.leaveType,
      fromDate: d.fromDate,
      toDate: d.toDate,
      reason: d.reason,
      destination: d.destination || null,
      status: 'pending',
      createdBy: ctx.userId,
    },
    t(ctx),
  );
  await audit(ctx, 'create', 'leave', l.id, null, d);
  return (await decorate(ctx, [l]))[0];
}
async function update(ctx, perms, id, d) {
  const l = await must(ctx, id, true);
  needHostel(perms, 'leave.edit', l.hostelId);
  if (l.status !== 'pending') throw unprocessable('Only a pending leave can be edited');
  const from = d.fromDate || l.fromDate;
  const to = d.toDate || l.toDate;
  checkDates(from, to);
  await assertNoOverlap(ctx, l.studentId, from, to, id);
  const before = (await decorate(ctx, [l]))[0];
  await l.update(
    clean({
      leaveType: d.leaveType,
      fromDate: d.fromDate,
      toDate: d.toDate,
      reason: d.reason,
      destination: d.destination,
    }),
    t(ctx),
  );
  await audit(ctx, 'update', 'leave', id, before, d);
  return (await decorate(ctx, [l]))[0];
}
/** Pending leaves, and approved ones that have not finished, can be cancelled. */
async function cancel(ctx, perms, id, d) {
  const l = await must(ctx, id, true);
  needHostel(perms, 'leave.cancel', l.hostelId);
  if (!(l.status === 'pending' || (l.status === 'approved' && l.toDate >= today())))
    throw unprocessable('This leave can no longer be cancelled');
  const from = l.status;
  await l.update({ status: 'cancelled', decisionNote: d.note || l.decisionNote }, t(ctx));
  await audit(ctx, 'cancel', 'leave', id, { status: from }, { status: 'cancelled' });
  return (await decorate(ctx, [l]))[0];
}
/** Maker-checker like expenses: whoever entered the request cannot approve or reject it (an Organization Owner may). */
async function decide(ctx, perms, id, to, d) {
  const l = await must(ctx, id, true);
  needHostel(perms, to === 'approved' ? 'leave.approve' : 'leave.reject', l.hostelId);
  if (l.status !== 'pending') throw unprocessable(`This leave is already ${l.status}`);
  if (l.createdBy === ctx.userId && !perms.isOwner)
    throw forbidden('You cannot decide a leave request you entered yourself');
  if (to === 'approved' && l.toDate < today())
    throw unprocessable('This leave has already ended; reject or cancel it instead');
  await l.update(
    { status: to, decidedBy: ctx.userId, decidedAt: new Date(), decisionNote: d.note || null },
    t(ctx),
  );
  await audit(
    ctx,
    to === 'approved' ? 'approve' : 'reject',
    'leave',
    id,
    { status: 'pending' },
    { status: to, note: d.note },
  );
  return (await decorate(ctx, [l]))[0];
}
module.exports = {
  list,
  create,
  update,
  cancel,
  approve: (c, p, id, d) => decide(c, p, id, 'approved', d),
  reject: (c, p, id, d) => decide(c, p, id, 'rejected', d),
};
