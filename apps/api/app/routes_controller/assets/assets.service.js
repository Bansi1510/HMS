const { assertNoDependents } = require('../../helpers/dependents');
const Decimal = require('decimal.js');
const { Asset, AssetHistory, Room, StaffMember, Vendor } = require('../../db/models');
const { notFound, unprocessable } = require('../../../utils/lib/errors');
const { page, like, audit, scopeOf, needHostel, unique } = require('../../helpers/tenantSql');
const { clean, inScope, Op, destroyRow, countBy } = require('../../helpers/query');
const {
  t,
  lockRow,
  hostelMap,
  mustHostel,
  today,
  addDays,
} = require('../attendance/attendance.common');
const { nextNo } = require('../finance/finance.common');

const dto = (a, L) => ({
  id: a.id,
  hostel_id: a.hostelId,
  hostel_name: L.hm.get(a.hostelId) || null,
  asset_tag: a.assetTag,
  name: a.name,
  category: a.category,
  serial_no: a.serialNo,
  status: a.status,
  room_id: a.roomId,
  room_no: a.roomId ? L.rm.get(a.roomId) || null : null,
  assigned_staff_id: a.assignedStaffId,
  assigned_to_name: a.assignedStaffId ? L.st.get(a.assignedStaffId) || null : null,
  vendor_id: a.vendorId,
  vendor_name: a.vendorId ? L.vn.get(a.vendorId) || null : null,
  purchase_date: a.purchaseDate,
  purchase_cost: a.purchaseCost,
  warranty_until: a.warrantyUntil,
  warranty_state: a.warrantyUntil
    ? a.warrantyUntil < today()
      ? 'expired'
      : a.warrantyUntil <= addDays(today(), 60)
        ? 'expiring'
        : 'valid'
    : null,
  notes: a.notes,
  created_at: a.created_at,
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
  const [hm, rooms, staff, vendors] = await Promise.all([
    hostelMap(ctx, ids('hostelId')),
    inOrg(Room, ids('roomId'), ['id', 'roomNo']),
    inOrg(StaffMember, ids('assignedStaffId'), ['id', 'fullName']),
    inOrg(Vendor, ids('vendorId'), ['id', 'name']),
  ]);
  const L = {
    hm,
    rm: new Map(rooms.map((r) => [r.id, r.roomNo])),
    st: new Map(staff.map((r) => [r.id, r.fullName])),
    vn: new Map(vendors.map((r) => [r.id, r.name])),
  };
  return rows.map((r) => dto(r, L));
}
const log = (ctx, a, event, extra = {}) =>
  AssetHistory.create(
    {
      organizationId: ctx.organizationId,
      assetId: a.id,
      event,
      createdBy: ctx.userId,
      ...extra,
    },
    t(ctx),
  );
function scopedWhere(ctx, perms, q) {
  const where = clean({ organizationId: ctx.organizationId, hostelId: q.hostelId });
  const and = [];
  const ids = scopeOf(perms, 'asset.view');
  if (ids) and.push({ hostelId: inScope(ids) });
  return { where, and };
}
async function list(ctx, perms, q) {
  const { limit, off, page: p } = page(q);
  const { where, and } = scopedWhere(ctx, perms, q);
  Object.assign(where, clean({ status: q.status, category: q.category, roomId: q.roomId }));
  const l = like(q.q);
  if (l)
    and.push({
      [Op.or]: [
        { name: { [Op.iLike]: l } },
        { assetTag: { [Op.iLike]: l } },
        { serialNo: { [Op.iLike]: l } },
      ],
    });
  if (q.warranty === 'expired') and.push({ warrantyUntil: { [Op.lt]: today() } });
  if (q.warranty === 'expiring')
    and.push({ warrantyUntil: { [Op.between]: [today(), addDays(today(), 60)] } });
  if (and.length) where[Op.and] = and;
  const { rows, count } = await Asset.findAndCountAll({
    where,
    order: [['created_at', 'DESC']],
    limit,
    offset: off,
    ...t(ctx),
  });
  return { rows: await decorate(ctx, rows), meta: { page: p, limit, total: count } };
}
async function must(ctx, id, lock) {
  const a = await Asset.findOne({
    where: { id, organizationId: ctx.organizationId },
    ...(lock ? lockRow(ctx) : t(ctx)),
  });
  if (!a) throw notFound('Asset not found');
  return a;
}
async function get(ctx, perms, id) {
  const a = await must(ctx, id);
  needHostel(perms, 'asset.view', a.hostelId);
  return (await decorate(ctx, [a]))[0];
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
  if (d.assignedStaffId) {
    const s = await StaffMember.findOne({
      where: {
        id: d.assignedStaffId,
        organizationId: ctx.organizationId,
        hostelId,
        status: 'active',
      },
      attributes: ['id'],
      ...t(ctx),
    });
    if (!s) throw unprocessable('Pick an active staff member of this hostel');
  }
  if (d.vendorId) {
    const v = await Vendor.findOne({
      where: { id: d.vendorId, organizationId: ctx.organizationId },
      attributes: ['id'],
      ...t(ctx),
    });
    if (!v) throw unprocessable('Unknown vendor');
  }
}
async function create(ctx, perms, d) {
  needHostel(perms, 'asset.add', d.hostelId);
  await mustHostel(ctx, d.hostelId);
  await checkRefs(ctx, d.hostelId, d);
  const tag = d.assetTag || (await nextNo(ctx, 'asset', 'AST'));
  const a = await unique(
    () =>
      Asset.create(
        {
          organizationId: ctx.organizationId,
          hostelId: d.hostelId,
          roomId: d.roomId || null,
          assignedStaffId: d.assignedStaffId || null,
          vendorId: d.vendorId || null,
          assetTag: tag,
          name: d.name,
          category: d.category,
          serialNo: d.serialNo || null,
          status: d.status,
          purchaseDate: d.purchaseDate || null,
          purchaseCost: d.purchaseCost,
          warrantyUntil: d.warrantyUntil || null,
          notes: d.notes || null,
          createdBy: ctx.userId,
        },
        t(ctx),
      ),
    'An asset with this tag already exists',
  );
  await log(ctx, a, 'registered', { toStatus: a.status, roomId: a.roomId, note: 'Registered' });
  await audit(ctx, 'create', 'asset', a.id, null, { asset_tag: tag, name: d.name });
  return (await decorate(ctx, [a]))[0];
}
async function update(ctx, perms, id, d) {
  const a = await must(ctx, id, true);
  needHostel(perms, 'asset.edit', a.hostelId);
  if (a.status === 'disposed') throw unprocessable('A disposed asset cannot be edited');
  await checkRefs(ctx, a.hostelId, d);
  const before = (await decorate(ctx, [a]))[0];
  const moved = 'roomId' in d && (d.roomId || null) !== (a.roomId || null);
  const assigned =
    'assignedStaffId' in d && (d.assignedStaffId || null) !== (a.assignedStaffId || null);
  await a.update(d, t(ctx));
  if (moved) await log(ctx, a, 'moved', { roomId: a.roomId, note: 'Room changed' });
  if (assigned) await log(ctx, a, 'assigned', { note: 'Assignee changed' });
  await audit(ctx, 'update', 'asset', id, before, d);
  return (await decorate(ctx, [a]))[0];
}
async function setStatus(ctx, perms, id, d) {
  const a = await must(ctx, id, true);
  needHostel(perms, 'asset.edit', a.hostelId);
  if (a.status === 'disposed') throw unprocessable('A disposed asset cannot change status');
  if (d.status === a.status)
    throw unprocessable('The asset is already ' + a.status.replace('_', ' '));
  if (['under_repair', 'disposed'].includes(d.status) && !d.note)
    throw unprocessable('Add a note for this status change');
  if (d.roomId) await checkRefs(ctx, a.hostelId, { roomId: d.roomId });
  const from = a.status;
  const patch = { status: d.status };
  if (d.status === 'in_store') patch.roomId = null;
  else if (d.roomId !== undefined) patch.roomId = d.roomId;
  if (d.status === 'disposed') patch.assignedStaffId = null;
  await a.update(patch, t(ctx));
  await log(ctx, a, 'status', {
    fromStatus: from,
    toStatus: d.status,
    note: d.note || null,
    roomId: a.roomId,
  });
  await audit(ctx, 'status', 'asset', id, { status: from }, patch);
  return (await decorate(ctx, [a]))[0];
}
async function history(ctx, perms, id) {
  const a = await must(ctx, id);
  needHostel(perms, 'asset.view', a.hostelId);
  const rows = await AssetHistory.findAll({
    where: { organizationId: ctx.organizationId, assetId: id },
    order: [['created_at', 'DESC']],
    ...t(ctx),
  });
  return rows.map((h) => ({
    id: h.id,
    event: h.event,
    from_status: h.fromStatus,
    to_status: h.toStatus,
    note: h.note,
    created_at: h.created_at,
  }));
}
async function remove(ctx, perms, id) {
  const a = await must(ctx, id, true);
  needHostel(perms, 'asset.delete', a.hostelId);
  await assertNoDependents(ctx, 'asset', id, a.assetTag);
  await destroyRow(ctx, Asset, id, 'Asset not found');
  await audit(ctx, 'delete', 'asset', id, { asset_tag: a.assetTag }, null);
  return { id };
}
async function summary(ctx, perms, q) {
  const { where, and } = scopedWhere(ctx, perms, q);
  if (and.length) where[Op.and] = and;
  const byStatus = await countBy(Asset, where, 'status', ctx);
  const byCategory = await countBy(
    Asset,
    { ...where, status: { [Op.ne]: 'disposed' } },
    'category',
    ctx,
  );
  const live = await Asset.findAll({
    where: { ...where, status: { [Op.ne]: 'disposed' } },
    attributes: ['purchaseCost', 'warrantyUntil'],
    ...t(ctx),
  });
  const soon = addDays(today(), 60);
  return {
    total: Object.values(byStatus).reduce((a, b) => a + b, 0),
    by_status: byStatus,
    by_category: byCategory,
    total_cost: live.reduce((a, r) => a.plus(r.purchaseCost || 0), new Decimal(0)).toFixed(2),
    warranty_expiring: live.filter(
      (r) => r.warrantyUntil && r.warrantyUntil >= today() && r.warrantyUntil <= soon,
    ).length,
    warranty_expired: live.filter((r) => r.warrantyUntil && r.warrantyUntil < today()).length,
  };
}
module.exports = { list, get, create, update, setStatus, history, remove, summary };
