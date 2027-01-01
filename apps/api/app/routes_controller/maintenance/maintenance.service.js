const { assertNoDependents } = require('../../helpers/dependents');
const Decimal = require('decimal.js');
const { MaintenanceRequest, Complaint, Room, StaffMember } = require('../../db/models');
const { notFound, unprocessable } = require('../../../utils/lib/errors');
const { page, like, audit, scopeOf, needHostel } = require('../../helpers/tenantSql');
const { clean, inScope, Op, destroyRow, countBy } = require('../../helpers/query');
const { t, lockRow, hostelMap, mustHostel, today } = require('../attendance/attendance.common');
const { nextNo } = require('../finance/finance.common');

const dto = (m, L) => ({
  id: m.id,
  request_no: m.requestNo,
  hostel_id: m.hostelId,
  hostel_name: L.hm.get(m.hostelId) || null,
  room_id: m.roomId,
  room_no: m.roomId ? L.rm.get(m.roomId) || null : null,
  complaint_id: m.complaintId,
  complaint_no: m.complaintId ? L.cm.get(m.complaintId) || null : null,
  category: m.category,
  title: m.title,
  description: m.description,
  priority: m.priority,
  status: m.status,
  estimated_cost: m.estimatedCost,
  actual_cost: m.actualCost,
  vendor_name: m.vendorName,
  scheduled_on: m.scheduledOn,
  completed_on: m.completedOn,
  assigned_to_staff_id: m.assignedToStaffId,
  assigned_to_name: m.assignedToStaffId ? L.st.get(m.assignedToStaffId) || null : null,
  approved_at: m.approvedAt,
  reject_reason: m.rejectReason,
  cancel_reason: m.cancelReason,
  created_at: m.created_at,
});
async function decorate(ctx, rows) {
  const ids = (k) => [...new Set(rows.map((r) => r[k]).filter(Boolean))];
  const inOrg = (Model, list, attributes) =>
    list.length
      ? Model.findAll({
          where: { organizationId: ctx.organizationId, id: { [Op.in]: list } },
          attributes,
          paranoid: false,
          ...t(ctx),
        })
      : [];
  const [hm, rooms, cms, staff] = await Promise.all([
    hostelMap(ctx, ids('hostelId')),
    inOrg(Room, ids('roomId'), ['id', 'roomNo']),
    inOrg(Complaint, ids('complaintId'), ['id', 'ticketNo']),
    inOrg(StaffMember, ids('assignedToStaffId'), ['id', 'fullName']),
  ]);
  const L = {
    hm,
    rm: new Map(rooms.map((r) => [r.id, r.roomNo])),
    cm: new Map(cms.map((r) => [r.id, r.ticketNo])),
    st: new Map(staff.map((r) => [r.id, r.fullName])),
  };
  return rows.map((r) => dto(r, L));
}
async function list(ctx, perms, q) {
  const { limit, off, page: p } = page(q);
  const where = clean({
    organizationId: ctx.organizationId,
    hostelId: q.hostelId,
    status: q.status,
    priority: q.priority,
    category: q.category,
  });
  const and = [];
  const ids = scopeOf(perms, 'maintenance_request.view');
  if (ids) and.push({ hostelId: inScope(ids) });
  const l = like(q.q);
  if (l)
    and.push({
      [Op.or]: [
        { requestNo: { [Op.iLike]: l } },
        { title: { [Op.iLike]: l } },
        { vendorName: { [Op.iLike]: l } },
      ],
    });
  if (and.length) where[Op.and] = and;
  const { rows, count } = await MaintenanceRequest.findAndCountAll({
    where,
    order: [['created_at', 'DESC']],
    limit,
    offset: off,
    ...t(ctx),
  });
  return { rows: await decorate(ctx, rows), meta: { page: p, limit, total: count } };
}
async function must(ctx, id, lock) {
  const m = await MaintenanceRequest.findOne({
    where: { id, organizationId: ctx.organizationId },
    ...(lock ? lockRow(ctx) : t(ctx)),
  });
  if (!m) throw notFound('Maintenance request not found');
  return m;
}
async function get(ctx, perms, id) {
  const m = await must(ctx, id);
  needHostel(perms, 'maintenance_request.view', m.hostelId);
  return (await decorate(ctx, [m]))[0];
}
async function checkRefs(ctx, hostelId, d) {
  if (d.roomId) {
    const r = await Room.findOne({
      where: { id: d.roomId, organizationId: ctx.organizationId, hostelId },
      attributes: ['id'],
      ...t(ctx),
    });
    if (!r) throw unprocessable('Unknown room for this hostel');
  }
  if (d.complaintId) {
    const c = await Complaint.findOne({
      where: { id: d.complaintId, organizationId: ctx.organizationId, hostelId },
      attributes: ['id'],
      ...t(ctx),
    });
    if (!c) throw unprocessable('Unknown complaint for this hostel');
  }
  if (d.assignedToStaffId) {
    const s = await StaffMember.findOne({
      where: {
        id: d.assignedToStaffId,
        organizationId: ctx.organizationId,
        hostelId,
        status: 'active',
      },
      attributes: ['id'],
      ...t(ctx),
    });
    if (!s) throw unprocessable('Pick an active staff member of this hostel');
  }
}
async function create(ctx, perms, d) {
  needHostel(perms, 'maintenance_request.add', d.hostelId);
  await mustHostel(ctx, d.hostelId);
  await checkRefs(ctx, d.hostelId, d);
  const m = await MaintenanceRequest.create(
    {
      organizationId: ctx.organizationId,
      hostelId: d.hostelId,
      roomId: d.roomId || null,
      complaintId: d.complaintId || null,
      assignedToStaffId: d.assignedToStaffId || null,
      requestNo: await nextNo(ctx, 'maintenance', 'MNT'),
      category: d.category,
      title: d.title,
      description: d.description || null,
      priority: d.priority,
      status: 'requested',
      estimatedCost: d.estimatedCost,
      vendorName: d.vendorName || null,
      scheduledOn: d.scheduledOn || null,
      createdBy: ctx.userId,
    },
    t(ctx),
  );
  await audit(ctx, 'create', 'maintenance_request', m.id, null, {
    request_no: m.requestNo,
    title: d.title,
  });
  return (await decorate(ctx, [m]))[0];
}
async function update(ctx, perms, id, d) {
  const m = await must(ctx, id, true);
  needHostel(perms, 'maintenance_request.edit', m.hostelId);
  if (m.status !== 'requested') throw unprocessable('Only a requested work order can be edited');
  await checkRefs(ctx, m.hostelId, d);
  const before = (await decorate(ctx, [m]))[0];
  const patch = { ...d };
  await m.update(patch, t(ctx));
  await audit(ctx, 'update', 'maintenance_request', id, before, d);
  return (await decorate(ctx, [m]))[0];
}
/** One guarded status move. `needs` is the right required for the hostel; `from` the allowed current statuses. */
async function move(ctx, perms, id, { key, from, name, action, patch, pre }) {
  const m = await must(ctx, id, true);
  needHostel(perms, key, m.hostelId);
  if (m.status === 'completed') throw unprocessable('A completed work order cannot be changed');
  if (!from.includes(m.status))
    throw unprocessable(`A ${m.status.replace('_', ' ')} work order cannot be ${name}`);
  if (pre) await pre(m);
  const before = { status: m.status };
  const p = patch(m);
  await m.update(p, t(ctx));
  await audit(ctx, action, 'maintenance_request', id, before, p);
  return (await decorate(ctx, [m]))[0];
}
const approve = (ctx, perms, id, d) =>
  move(ctx, perms, id, {
    key: 'maintenance_request.approve',
    from: ['requested'],
    name: 'approved',
    action: 'approve',
    pre: (m) => checkRefs(ctx, m.hostelId, d),
    patch: () => ({
      status: 'approved',
      approvedBy: ctx.userId,
      approvedAt: new Date(),
      ...(d.scheduledOn ? { scheduledOn: d.scheduledOn } : {}),
      ...(d.assignedToStaffId ? { assignedToStaffId: d.assignedToStaffId } : {}),
    }),
  });
const reject = (ctx, perms, id, d) =>
  move(ctx, perms, id, {
    key: 'maintenance_request.approve',
    from: ['requested'],
    name: 'rejected',
    action: 'reject',
    patch: () => ({ status: 'rejected', rejectReason: d.reason }),
  });
const start = (ctx, perms, id) =>
  move(ctx, perms, id, {
    key: 'maintenance_request.edit',
    from: ['approved'],
    name: 'started',
    action: 'start',
    patch: () => ({ status: 'in_progress' }),
  });
const complete = (ctx, perms, id, d) =>
  move(ctx, perms, id, {
    key: 'maintenance_request.edit',
    from: ['in_progress'],
    name: 'completed',
    action: 'complete',
    patch: () => {
      const cost = new Decimal(d.actualCost);
      if (cost.isNegative()) throw unprocessable('Actual cost cannot be negative');
      return {
        status: 'completed',
        actualCost: cost.toFixed(2),
        completedOn: d.completedOn || today(),
        ...(d.vendorName ? { vendorName: d.vendorName } : {}),
      };
    },
  });
const cancel = (ctx, perms, id, d) =>
  move(ctx, perms, id, {
    key: 'maintenance_request.cancel',
    from: ['requested', 'approved', 'in_progress'],
    name: 'cancelled',
    action: 'cancel',
    patch: () => ({ status: 'cancelled', cancelReason: d.reason }),
  });
async function remove(ctx, perms, id) {
  const m = await must(ctx, id, true);
  needHostel(perms, 'maintenance_request.delete', m.hostelId);
  if (!['requested', 'rejected', 'cancelled'].includes(m.status))
    throw unprocessable('Only a requested, rejected or cancelled work order can be deleted');
  await assertNoDependents(ctx, 'maintenance_request', id, m.requestNo);
  await destroyRow(ctx, MaintenanceRequest, id, 'Maintenance request not found');
  await audit(ctx, 'delete', 'maintenance_request', id, { request_no: m.requestNo }, null);
  return { id };
}
async function summary(ctx, perms, q) {
  const where = clean({ organizationId: ctx.organizationId, hostelId: q.hostelId });
  const ids = scopeOf(perms, 'maintenance_request.view');
  if (ids) where[Op.and] = [{ hostelId: inScope(ids) }];
  const byStatus = await countBy(MaintenanceRequest, where, 'status', ctx);
  const live = { ...where, status: { [Op.in]: ['requested', 'approved', 'in_progress'] } };
  const byPriority = await countBy(MaintenanceRequest, live, 'priority', ctx);
  const done = await MaintenanceRequest.findAll({
    where: { ...where, status: 'completed' },
    attributes: ['estimatedCost', 'actualCost'],
    ...t(ctx),
  });
  const sum = (k) => done.reduce((a, r) => a.plus(r[k] || 0), new Decimal(0)).toFixed(2);
  return {
    total: Object.values(byStatus).reduce((a, b) => a + b, 0),
    pending_total:
      (byStatus.requested || 0) + (byStatus.approved || 0) + (byStatus.in_progress || 0),
    by_status: byStatus,
    pending_by_priority: byPriority,
    completed_estimated: sum('estimatedCost'),
    completed_actual: sum('actualCost'),
  };
}
module.exports = {
  list,
  get,
  create,
  update,
  approve,
  reject,
  start,
  complete,
  cancel,
  remove,
  summary,
};
