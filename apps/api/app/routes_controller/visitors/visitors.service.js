const { Visitor } = require('../../db/models');
const { notFound, unprocessable } = require('../../../utils/lib/errors');
const { page, like, audit, scopeOf, needHostel } = require('../../helpers/tenantSql');
const { clean, inScope, Op, destroyRow } = require('../../helpers/query');
const { assertNoDependents } = require('../../helpers/dependents');
const {
  t,
  lockRow,
  addDays,
  studentMap,
  hostelMap,
  studentIdsLike,
  mustHostel,
} = require('../attendance/attendance.common');

/** ID numbers are sensitive: only the last 4 characters leave the server. */
const maskId = (v) => (v ? `${'•'.repeat(Math.max(v.length - 4, 0))}${v.slice(-4)}` : null);
const dto = (v, sm, hm) => ({
  id: v.id,
  hostel_id: v.hostelId,
  hostel_name: hm.get(v.hostelId) || null,
  student_id: v.studentId,
  student_name: sm.get(v.studentId)?.fullName || null,
  admission_no: sm.get(v.studentId)?.admissionNo || null,
  visitor_name: v.visitorName,
  phone: v.phone,
  relation: v.relation,
  purpose: v.purpose,
  id_proof_type: v.idProofType,
  id_proof_no: maskId(v.idProofNo),
  status: v.status,
  expected_at: v.expectedAt,
  checked_in_at: v.checkedInAt,
  checked_out_at: v.checkedOutAt,
  decided_at: v.decidedAt,
  decision_note: v.decisionNote,
  created_at: v.created_at,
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
    hostelId: q.hostelId || undefined,
    status: q.status || undefined,
  });
  const and = [];
  const ids = scopeOf(perms, 'visitor.view');
  if (ids) and.push({ hostelId: inScope(ids) });
  if (q.date)
    and.push({
      created_at: {
        [Op.gte]: `${q.date}T00:00:00.000Z`,
        [Op.lt]: `${addDays(q.date, 1)}T00:00:00.000Z`,
      },
    });
  const l = like(q.q);
  if (l) {
    const sids = await studentIdsLike(ctx, l);
    and.push({
      [Op.or]: [
        { visitorName: { [Op.iLike]: l } },
        { phone: { [Op.iLike]: l } },
        { studentId: inScope(sids) },
      ],
    });
  }
  if (and.length) where[Op.and] = and;
  const { rows, count } = await Visitor.findAndCountAll({
    where,
    order: [['created_at', 'DESC']],
    limit,
    offset: off,
    ...t(ctx),
  });
  const inside = await Visitor.count({
    where: {
      organizationId: ctx.organizationId,
      status: 'checked_in',
      ...(ids ? { hostelId: inScope(ids) } : {}),
      ...(q.hostelId ? { hostelId: q.hostelId } : {}),
    },
    ...t(ctx),
  });
  return { rows: await decorate(ctx, rows), meta: { page: p, limit, total: count, inside } };
}
const must = async (ctx, id) => {
  const v = await Visitor.findOne({
    where: { id, organizationId: ctx.organizationId },
    ...lockRow(ctx),
  });
  if (!v) throw notFound('Visitor entry not found');
  return v;
};
async function create(ctx, perms, d) {
  const s = (await studentMap(ctx, [d.studentId])).get(d.studentId);
  if (!s || s.status !== 'active' || !s.hostelId)
    throw unprocessable('Visitors can only be registered for an active student with a hostel');
  needHostel(perms, 'visitor.add', s.hostelId);
  await mustHostel(ctx, s.hostelId);
  const v = await Visitor.create(
    {
      organizationId: ctx.organizationId,
      hostelId: s.hostelId,
      studentId: d.studentId,
      visitorName: d.visitorName,
      phone: d.phone || null,
      relation: d.relation || null,
      purpose: d.purpose || null,
      idProofType: d.idProofType || null,
      idProofNo: d.idProofNo || null,
      expectedAt: d.expectedAt || null,
      status: 'pending',
      createdBy: ctx.userId,
    },
    t(ctx),
  );
  await audit(ctx, 'create', 'visitor', v.id, null, {
    studentId: d.studentId,
    visitorName: d.visitorName,
  });
  return (await decorate(ctx, [v]))[0];
}
async function move(ctx, perms, id, { right, from, to, patch, action, note }) {
  const v = await must(ctx, id);
  needHostel(perms, right, v.hostelId);
  if (!from.includes(v.status)) throw unprocessable(`This visit is ${v.status.replace('_', ' ')}`);
  const prev = v.status;
  await v.update({ status: to, ...patch }, t(ctx));
  await audit(ctx, action, 'visitor', id, { status: prev }, { status: to, note });
  return (await decorate(ctx, [v]))[0];
}
const decided = (ctx, d) => ({
  decidedBy: ctx.userId,
  decidedAt: new Date(),
  decisionNote: d.note || null,
});
async function checkIn(ctx, perms, id) {
  const v = await must(ctx, id);
  const s = (await studentMap(ctx, [v.studentId])).get(v.studentId);
  if (!s || s.status !== 'active') throw unprocessable('The student is no longer active');
  return move(ctx, perms, id, {
    right: 'visitor.edit',
    from: ['approved'],
    to: 'checked_in',
    patch: { checkedInAt: new Date() },
    action: 'check_in',
  });
}
module.exports = {
  list,
  create,
  approve: (c, p, id, d) =>
    move(c, p, id, {
      right: 'visitor.approve',
      from: ['pending'],
      to: 'approved',
      patch: decided(c, d),
      action: 'approve',
      note: d.note,
    }),
  reject: (c, p, id, d) =>
    move(c, p, id, {
      right: 'visitor.reject',
      from: ['pending'],
      to: 'rejected',
      patch: decided(c, d),
      action: 'reject',
      note: d.note,
    }),
  checkIn,
  checkOut: (c, p, id) =>
    move(c, p, id, {
      right: 'visitor.edit',
      from: ['checked_in'],
      to: 'checked_out',
      patch: { checkedOutAt: new Date() },
      action: 'check_out',
    }),
  async remove(ctx, perms, id) {
    const v = await must(ctx, id);
    needHostel(perms, 'visitor.delete', v.hostelId);
    if (!['pending', 'rejected'].includes(v.status))
      throw unprocessable('Only a pending or rejected entry can be deleted');
    await assertNoDependents(ctx, 'visitor', id);
    await destroyRow(ctx, Visitor, id, 'Visitor entry not found');
    await audit(ctx, 'delete', 'visitor', id, { visitorName: v.visitorName }, null);
    return { id };
  },
};
