const {
  Complaint,
  ComplaintComment,
  StaffMember,
  Room,
  Student,
  User,
  MaintenanceRequest,
} = require('../../db/models');
const { assertNoDependents } = require('../../helpers/dependents');
const { notFound, unprocessable } = require('../../../utils/lib/errors');
const { page, like, audit, scopeOf, needHostel } = require('../../helpers/tenantSql');
const { clean, inScope, Op, destroyRow, countBy } = require('../../helpers/query');
const {
  t,
  lockRow,
  hostelMap,
  studentMap,
  studentIdsLike,
  mustHostel,
} = require('../attendance/attendance.common');
const { nextNo } = require('../finance/finance.common');

// open -> in_progress -> resolved -> closed ; a resolved complaint can be reopened (-> in_progress)
const NEXT = {
  open: ['in_progress'],
  in_progress: ['resolved'],
  resolved: ['closed', 'in_progress'],
  closed: [],
  cancelled: [],
};
const LABEL = { in_progress: 'In progress', resolved: 'Resolved', closed: 'Closed' };

async function lookups(ctx, rows) {
  const [hm, sm] = await Promise.all([
    hostelMap(
      ctx,
      rows.map((r) => r.hostelId),
    ),
    studentMap(
      ctx,
      rows.map((r) => r.studentId),
    ),
  ]);
  const roomIds = [...new Set(rows.map((r) => r.roomId).filter(Boolean))];
  const staffIds = [...new Set(rows.map((r) => r.assignedToStaffId).filter(Boolean))];
  const rooms = roomIds.length
    ? await Room.findAll({
        where: { organizationId: ctx.organizationId, id: { [Op.in]: roomIds } },
        attributes: ['id', 'roomNo'],
        paranoid: false,
        ...t(ctx),
      })
    : [];
  const staff = staffIds.length
    ? await StaffMember.findAll({
        where: { organizationId: ctx.organizationId, id: { [Op.in]: staffIds } },
        attributes: ['id', 'fullName'],
        paranoid: false,
        ...t(ctx),
      })
    : [];
  return {
    hm,
    sm,
    rm: new Map(rooms.map((r) => [r.id, r.roomNo])),
    st: new Map(staff.map((s) => [s.id, s.fullName])),
  };
}
const dto = (c, L) => {
  const s = c.studentId ? L.sm.get(c.studentId) : null;
  return {
    id: c.id,
    ticket_no: c.ticketNo,
    hostel_id: c.hostelId,
    hostel_name: L.hm.get(c.hostelId) || null,
    student_id: c.studentId,
    student_name: s?.fullName || null,
    admission_no: s?.admissionNo || null,
    room_id: c.roomId,
    room_no: c.roomId ? L.rm.get(c.roomId) || null : null,
    category: c.category,
    title: c.title,
    description: c.description,
    priority: c.priority,
    status: c.status,
    assigned_to_staff_id: c.assignedToStaffId,
    assigned_to_name: c.assignedToStaffId ? L.st.get(c.assignedToStaffId) || null : null,
    resolution_note: c.resolutionNote,
    resolved_at: c.resolvedAt,
    closed_at: c.closedAt,
    cancel_reason: c.cancelReason,
    raised_by_user_id: c.raisedByUserId,
    created_at: c.created_at,
  };
};
const decorate = async (ctx, rows) => {
  const L = await lookups(ctx, rows);
  return rows.map((r) => dto(r, L));
};

async function list(ctx, perms, q) {
  const { limit, off, page: p } = page(q);
  const where = clean({
    organizationId: ctx.organizationId,
    hostelId: q.hostelId,
    status: q.status,
    priority: q.priority,
    category: q.category,
    assignedToStaffId: q.assignedTo,
  });
  const and = [];
  const ids = scopeOf(perms, 'complaint.view');
  if (ids) and.push({ hostelId: inScope(ids) });
  const l = like(q.q);
  if (l) {
    const sids = await studentIdsLike(ctx, l);
    and.push({
      [Op.or]: [
        { ticketNo: { [Op.iLike]: l } },
        { title: { [Op.iLike]: l } },
        ...(sids.length ? [{ studentId: { [Op.in]: sids } }] : []),
      ],
    });
  }
  if (and.length) where[Op.and] = and;
  const { rows, count } = await Complaint.findAndCountAll({
    where,
    order: [['created_at', 'DESC']],
    limit,
    offset: off,
    ...t(ctx),
  });
  return { rows: await decorate(ctx, rows), meta: { page: p, limit, total: count } };
}
async function must(ctx, id, lock) {
  const c = await Complaint.findOne({
    where: { id, organizationId: ctx.organizationId },
    ...(lock ? lockRow(ctx) : t(ctx)),
  });
  if (!c) throw notFound('Complaint not found');
  return c;
}
async function note(ctx, complaintId, body, { kind = 'system', isInternal = false } = {}) {
  return ComplaintComment.create(
    {
      organizationId: ctx.organizationId,
      complaintId,
      authorUserId: ctx.userId,
      kind,
      body,
      isInternal,
    },
    t(ctx),
  );
}
async function timeline(ctx, perms, c) {
  const rows = await ComplaintComment.findAll({
    where: { organizationId: ctx.organizationId, complaintId: c.id },
    order: [['created_at', 'ASC']],
    ...t(ctx),
  });
  const canInternal = perms.can('complaint.edit', { hostelId: c.hostelId });
  const visible = rows.filter((r) => canInternal || !r.isInternal);
  const uids = [...new Set(visible.map((r) => r.authorUserId).filter(Boolean))];
  const users = uids.length
    ? await User.findAll({
        where: { id: { [Op.in]: uids } },
        attributes: ['id', 'name'],
        paranoid: false,
        ...t(ctx),
      })
    : [];
  const um = new Map(users.map((u) => [u.id, u.name]));
  return visible.map((r) => ({
    id: r.id,
    kind: r.kind,
    body: r.body,
    is_internal: r.isInternal,
    author_user_id: r.authorUserId,
    author_name: r.authorUserId ? um.get(r.authorUserId) || null : null,
    created_at: r.created_at,
  }));
}
async function get(ctx, perms, id) {
  const c = await must(ctx, id);
  needHostel(perms, 'complaint.view', c.hostelId);
  const linked = await MaintenanceRequest.findAll({
    where: { organizationId: ctx.organizationId, complaintId: c.id },
    attributes: ['id', 'requestNo', 'status', 'title'],
    ...t(ctx),
  });
  return {
    ...(await decorate(ctx, [c]))[0],
    comments: await timeline(ctx, perms, c),
    maintenance: linked.map((m) => ({
      id: m.id,
      request_no: m.requestNo,
      status: m.status,
      title: m.title,
    })),
  };
}
async function checkRefs(ctx, hostelId, d) {
  if (d.studentId) {
    const s = await Student.findOne({
      where: { id: d.studentId, organizationId: ctx.organizationId },
      attributes: ['id', 'hostelId'],
      ...t(ctx),
    });
    if (!s) throw unprocessable('Unknown student');
    if (s.hostelId && s.hostelId !== hostelId)
      throw unprocessable('That student belongs to another hostel');
  }
  if (d.roomId) {
    const r = await Room.findOne({
      where: { id: d.roomId, organizationId: ctx.organizationId, hostelId },
      attributes: ['id'],
      ...t(ctx),
    });
    if (!r) throw unprocessable('Unknown room for this hostel');
  }
}
async function create(ctx, perms, d) {
  needHostel(perms, 'complaint.add', d.hostelId);
  await mustHostel(ctx, d.hostelId);
  await checkRefs(ctx, d.hostelId, d);
  const c = await Complaint.create(
    {
      organizationId: ctx.organizationId,
      hostelId: d.hostelId,
      studentId: d.studentId || null,
      roomId: d.roomId || null,
      raisedByUserId: ctx.userId,
      ticketNo: await nextNo(ctx, 'complaint', 'CMP'),
      category: d.category,
      title: d.title,
      description: d.description || null,
      priority: d.priority,
      status: 'open',
      createdBy: ctx.userId,
    },
    t(ctx),
  );
  await note(ctx, c.id, 'Complaint raised');
  await audit(ctx, 'create', 'complaint', c.id, null, { ticket_no: c.ticketNo, title: d.title });
  return (await decorate(ctx, [c]))[0];
}
async function update(ctx, perms, id, d) {
  const c = await must(ctx, id, true);
  needHostel(perms, 'complaint.edit', c.hostelId);
  if (c.status !== 'open') throw unprocessable('Only an open complaint can be edited');
  await checkRefs(ctx, c.hostelId, d);
  const before = (await decorate(ctx, [c]))[0];
  await c.update(clean(d), t(ctx));
  if (d.roomId === null) await c.update({ roomId: null }, t(ctx));
  if (d.description === null) await c.update({ description: null }, t(ctx));
  await audit(ctx, 'update', 'complaint', id, before, d);
  return (await decorate(ctx, [c]))[0];
}
async function assign(ctx, perms, id, d) {
  const c = await must(ctx, id, true);
  needHostel(perms, 'complaint.edit', c.hostelId);
  if (!['open', 'in_progress'].includes(c.status))
    throw unprocessable(`A ${c.status.replace('_', ' ')} complaint cannot be assigned`);
  let name = null;
  if (d.staffId) {
    const s = await StaffMember.findOne({
      where: {
        id: d.staffId,
        organizationId: ctx.organizationId,
        hostelId: c.hostelId,
        status: 'active',
      },
      ...t(ctx),
    });
    if (!s) throw unprocessable('Pick an active staff member of this hostel');
    name = s.fullName;
  }
  const patch = { assignedToStaffId: d.staffId };
  if (d.staffId && c.status === 'open') patch.status = 'in_progress'; // picking it up starts the work
  const before = { status: c.status, assigned_to: c.assignedToStaffId };
  await c.update(patch, t(ctx));
  await note(
    ctx,
    id,
    d.staffId
      ? `Assigned to ${name}${patch.status ? ' (now in progress)' : ''}`
      : 'Assignment removed',
  );
  await audit(ctx, 'assign', 'complaint', id, before, patch);
  return (await decorate(ctx, [c]))[0];
}
async function setStatus(ctx, perms, id, d) {
  const c = await must(ctx, id, true);
  needHostel(perms, 'complaint.edit', c.hostelId);
  if (!(NEXT[c.status] || []).includes(d.status))
    throw unprocessable(`A ${c.status.replace('_', ' ')} complaint cannot be moved to ${d.status}`);
  if (d.status === 'resolved' && !d.note)
    throw unprocessable('Add a resolution note when resolving a complaint');
  const patch = { status: d.status };
  if (d.status === 'resolved')
    Object.assign(patch, { resolutionNote: d.note, resolvedAt: new Date() });
  if (d.status === 'closed') patch.closedAt = new Date();
  if (d.status === 'in_progress' && c.status === 'resolved')
    Object.assign(patch, { resolvedAt: null, resolutionNote: null }); // reopened
  const before = { status: c.status };
  await c.update(patch, t(ctx));
  const reopened = d.status === 'in_progress' && before.status === 'resolved';
  await note(ctx, id, `${reopened ? 'Reopened' : LABEL[d.status]}${d.note ? `: ${d.note}` : ''}`);
  await audit(ctx, 'status', 'complaint', id, before, { status: d.status });
  return (await decorate(ctx, [c]))[0];
}
async function comment(ctx, perms, id, d) {
  const c = await must(ctx, id);
  needHostel(perms, 'complaint.edit', c.hostelId);
  if (['closed', 'cancelled'].includes(c.status))
    throw unprocessable(`A ${c.status} complaint cannot be commented on`);
  const row = await note(ctx, id, d.body, { kind: 'comment', isInternal: d.isInternal });
  return { id: row.id, body: row.body, is_internal: row.isInternal, created_at: row.created_at };
}
async function cancel(ctx, perms, id, d) {
  const c = await must(ctx, id, true);
  needHostel(perms, 'complaint.cancel', c.hostelId);
  if (!['open', 'in_progress'].includes(c.status))
    throw unprocessable(`A ${c.status.replace('_', ' ')} complaint cannot be cancelled`);
  const before = { status: c.status };
  await c.update({ status: 'cancelled', cancelReason: d.reason }, t(ctx));
  await note(ctx, id, `Cancelled: ${d.reason}`);
  await audit(ctx, 'cancel', 'complaint', id, before, { status: 'cancelled', reason: d.reason });
  return (await decorate(ctx, [c]))[0];
}
async function remove(ctx, perms, id) {
  const c = await must(ctx, id, true);
  needHostel(perms, 'complaint.delete', c.hostelId);
  if (!['open', 'cancelled'].includes(c.status))
    throw unprocessable('Only an open or cancelled complaint can be deleted');
  await assertNoDependents(ctx, 'complaint', id, c.ticketNo);
  await destroyRow(ctx, Complaint, id, 'Complaint not found');
  await audit(ctx, 'delete', 'complaint', id, { ticket_no: c.ticketNo }, null);
  return { id };
}
async function summary(ctx, perms, q) {
  const where = clean({ organizationId: ctx.organizationId, hostelId: q.hostelId });
  const ids = scopeOf(perms, 'complaint.view');
  if (ids) where[Op.and] = [{ hostelId: inScope(ids) }];
  const byStatus = await countBy(Complaint, where, 'status', ctx);
  const openWhere = { ...where, status: { [Op.in]: ['open', 'in_progress'] } };
  const byPriority = await countBy(Complaint, openWhere, 'priority', ctx);
  const byCategory = await countBy(Complaint, openWhere, 'category', ctx);
  const total = Object.values(byStatus).reduce((a, b) => a + b, 0);
  return {
    total,
    open_total: (byStatus.open || 0) + (byStatus.in_progress || 0),
    by_status: byStatus,
    open_by_priority: byPriority,
    open_by_category: byCategory,
  };
}
module.exports = {
  list,
  get,
  create,
  update,
  assign,
  setStatus,
  comment,
  cancel,
  remove,
  summary,
  must,
};
