const { assertNoDependents } = require('../../helpers/dependents');
const Decimal = require('decimal.js');
const { PurchaseOrder, PurchaseOrderLine, InventoryItem, Vendor } = require('../../db/models');
const { notFound, unprocessable } = require('../../../utils/lib/errors');
const { page, like, audit, scopeOf, needHostel } = require('../../helpers/tenantSql');
const { clean, inScope, Op, destroyRow, countBy } = require('../../helpers/query');
const { t, lockRow, hostelMap, mustHostel, today } = require('../attendance/attendance.common');
const { nextNo } = require('../finance/finance.common');
const { applyMovement } = require('../inventory/stock.common');

const dto = (p, L) => ({
  id: p.id,
  po_no: p.poNo,
  hostel_id: p.hostelId,
  hostel_name: L.hm.get(p.hostelId) || null,
  vendor_id: p.vendorId,
  vendor_name: L.vn.get(p.vendorId) || null,
  status: p.status,
  order_date: p.orderDate,
  expected_on: p.expectedOn,
  total_amount: p.totalAmount,
  notes: p.notes,
  approved_at: p.approvedAt,
  received_on: p.receivedOn,
  cancel_reason: p.cancelReason,
  line_count: L.lc ? L.lc.get(p.id) || 0 : undefined,
  created_at: p.created_at,
});
async function decorate(ctx, rows) {
  const vids = [...new Set(rows.map((r) => r.vendorId))];
  const [hm, vendors, counts] = await Promise.all([
    hostelMap(ctx, [...new Set(rows.map((r) => r.hostelId))]),
    vids.length
      ? Vendor.findAll({
          where: { organizationId: ctx.organizationId, id: { [Op.in]: vids } },
          attributes: ['id', 'name'],
          paranoid: false,
          ...t(ctx),
        })
      : [],
    rows.length
      ? countBy(
          PurchaseOrderLine,
          {
            organizationId: ctx.organizationId,
            purchaseOrderId: { [Op.in]: rows.map((r) => r.id) },
          },
          'purchase_order_id',
          ctx,
        )
      : {},
  ]);
  const L = {
    hm,
    vn: new Map(vendors.map((v) => [v.id, v.name])),
    lc: new Map(Object.entries(counts)),
  };
  return rows.map((r) => dto(r, L));
}
async function withLines(ctx, po) {
  const [base] = await decorate(ctx, [po]);
  const lines = await PurchaseOrderLine.findAll({
    where: { organizationId: ctx.organizationId, purchaseOrderId: po.id },
    order: [['created_at', 'ASC']],
    ...t(ctx),
  });
  const ids = [...new Set(lines.map((l) => l.itemId))];
  const items = ids.length
    ? await InventoryItem.findAll({
        where: { organizationId: ctx.organizationId, id: { [Op.in]: ids } },
        attributes: ['id', 'code', 'name', 'unit'],
        paranoid: false,
        ...t(ctx),
      })
    : [];
  const im = new Map(items.map((i) => [i.id, i]));
  return {
    ...base,
    lines: lines.map((l) => ({
      id: l.id,
      item_id: l.itemId,
      item_code: im.get(l.itemId)?.code || null,
      item_name: im.get(l.itemId)?.name || null,
      unit: im.get(l.itemId)?.unit || null,
      quantity: l.quantity,
      unit_cost: l.unitCost,
      line_total: l.lineTotal,
    })),
  };
}
function scopedWhere(ctx, perms, q) {
  const where = clean({ organizationId: ctx.organizationId, hostelId: q.hostelId });
  const and = [];
  const ids = scopeOf(perms, 'purchase_order.view');
  if (ids) and.push({ hostelId: inScope(ids) });
  return { where, and };
}
async function list(ctx, perms, q) {
  const { limit, off, page: p } = page(q);
  const { where, and } = scopedWhere(ctx, perms, q);
  Object.assign(where, clean({ status: q.status, vendorId: q.vendorId }));
  const l = like(q.q);
  if (l) and.push({ poNo: { [Op.iLike]: l } });
  if (and.length) where[Op.and] = and;
  const { rows, count } = await PurchaseOrder.findAndCountAll({
    where,
    order: [['created_at', 'DESC']],
    limit,
    offset: off,
    ...t(ctx),
  });
  return { rows: await decorate(ctx, rows), meta: { page: p, limit, total: count } };
}
async function must(ctx, id, lock) {
  const p = await PurchaseOrder.findOne({
    where: { id, organizationId: ctx.organizationId },
    ...(lock ? lockRow(ctx) : t(ctx)),
  });
  if (!p) throw notFound('Purchase order not found');
  return p;
}
async function get(ctx, perms, id) {
  const p = await must(ctx, id);
  needHostel(perms, 'purchase_order.view', p.hostelId);
  return withLines(ctx, p);
}
/** Validates lines against the hostel's active items and prices them with decimals. */
async function priceLines(ctx, hostelId, lines) {
  const ids = [...new Set(lines.map((l) => l.itemId))];
  if (ids.length !== lines.length) throw unprocessable('Each item can appear only once');
  const items = await InventoryItem.findAll({
    where: { organizationId: ctx.organizationId, hostelId, id: { [Op.in]: ids }, isActive: true },
    attributes: ['id'],
    ...t(ctx),
  });
  if (items.length !== ids.length) throw unprocessable('Pick active items of this hostel');
  const priced = lines.map((l) => ({
    ...l,
    lineTotal: new Decimal(l.quantity).times(l.unitCost).toDecimalPlaces(2).toFixed(2),
  }));
  const total = priced.reduce((a, l) => a.plus(l.lineTotal), new Decimal(0));
  if (total.gt(10_000_000)) throw unprocessable('Order total is too large');
  return { priced, total: total.toFixed(2) };
}
const writeLines = (ctx, poId, priced) =>
  PurchaseOrderLine.bulkCreate(
    priced.map((l) => ({
      organizationId: ctx.organizationId,
      purchaseOrderId: poId,
      itemId: l.itemId,
      quantity: l.quantity,
      unitCost: l.unitCost,
      lineTotal: l.lineTotal,
    })),
    t(ctx),
  );
async function mustVendor(ctx, vendorId) {
  const v = await Vendor.findOne({
    where: { id: vendorId, organizationId: ctx.organizationId, isActive: true },
    attributes: ['id'],
    ...t(ctx),
  });
  if (!v) throw unprocessable('Pick an active vendor');
}
async function create(ctx, perms, d) {
  needHostel(perms, 'purchase_order.add', d.hostelId);
  await mustHostel(ctx, d.hostelId);
  await mustVendor(ctx, d.vendorId);
  const { priced, total } = await priceLines(ctx, d.hostelId, d.lines);
  const po = await PurchaseOrder.create(
    {
      organizationId: ctx.organizationId,
      hostelId: d.hostelId,
      vendorId: d.vendorId,
      poNo: await nextNo(ctx, 'purchase_order', 'PO'),
      status: 'draft',
      orderDate: d.orderDate || today(),
      expectedOn: d.expectedOn || null,
      totalAmount: total,
      notes: d.notes || null,
      createdBy: ctx.userId,
    },
    t(ctx),
  );
  await writeLines(ctx, po.id, priced);
  await audit(ctx, 'create', 'purchase_order', po.id, null, { po_no: po.poNo, total });
  return withLines(ctx, po);
}
async function update(ctx, perms, id, d) {
  const po = await must(ctx, id, true);
  needHostel(perms, 'purchase_order.edit', po.hostelId);
  if (po.status !== 'draft') throw unprocessable('Only a draft order can be edited');
  if (d.vendorId) await mustVendor(ctx, d.vendorId);
  const patch = { ...d };
  delete patch.lines;
  if (d.lines) {
    const { priced, total } = await priceLines(ctx, po.hostelId, d.lines);
    await PurchaseOrderLine.destroy({
      where: { organizationId: ctx.organizationId, purchaseOrderId: id },
      force: true,
      ...t(ctx),
    });
    await writeLines(ctx, id, priced);
    patch.totalAmount = total;
  }
  await po.update(patch, t(ctx));
  await audit(ctx, 'update', 'purchase_order', id, null, { po_no: po.poNo });
  return withLines(ctx, po);
}
async function move(ctx, perms, id, { key, from, name, action, patch }) {
  const po = await must(ctx, id, true);
  needHostel(perms, key, po.hostelId);
  if (!from.includes(po.status)) throw unprocessable(`A ${po.status} order cannot be ${name}`);
  const before = { status: po.status };
  const p = await patch(po);
  await po.update(p, t(ctx));
  await audit(ctx, action, 'purchase_order', id, before, p);
  return withLines(ctx, po);
}
const approve = (ctx, perms, id) =>
  move(ctx, perms, id, {
    key: 'purchase_order.approve',
    from: ['draft'],
    name: 'approved',
    action: 'approve',
    patch: () => ({ status: 'approved', approvedBy: ctx.userId, approvedAt: new Date() }),
  });
const cancel = (ctx, perms, id, d) =>
  move(ctx, perms, id, {
    key: 'purchase_order.cancel',
    from: ['draft', 'approved'],
    name: 'cancelled',
    action: 'cancel',
    patch: () => ({ status: 'cancelled', cancelReason: d.reason }),
  });
/** Receiving books every line as a stock-in (ledger row per line) and freezes the order. */
const receive = (ctx, perms, id, d) =>
  move(ctx, perms, id, {
    key: 'purchase_order.edit',
    from: ['approved'],
    name: 'received',
    action: 'receive',
    patch: async (po) => {
      const lines = await PurchaseOrderLine.findAll({
        where: { organizationId: ctx.organizationId, purchaseOrderId: po.id },
        order: [['item_id', 'ASC']], // fixed lock order: two receipts never deadlock
        ...t(ctx),
      });
      const on = d.receivedOn || today();
      for (const l of lines) {
        const item = await InventoryItem.findOne({
          where: { id: l.itemId, organizationId: ctx.organizationId },
          ...lockRow(ctx),
        });
        if (!item || !item.isActive)
          throw unprocessable('An item on this order is no longer active');
        await applyMovement(ctx, item, {
          type: 'in',
          delta: l.quantity,
          unitCost: l.unitCost,
          reference: po.poNo,
          reason: 'Purchase order received',
          movedOn: on,
          purchaseOrderId: po.id,
        });
        await item.update({ unitCost: l.unitCost }, t(ctx));
      }
      return { status: 'received', receivedOn: on, receivedBy: ctx.userId };
    },
  });
async function remove(ctx, perms, id) {
  const po = await must(ctx, id, true);
  needHostel(perms, 'purchase_order.delete', po.hostelId);
  if (!['draft', 'cancelled'].includes(po.status))
    throw unprocessable('Only a draft or cancelled order can be deleted');
  await assertNoDependents(ctx, 'purchase_order', id, po.poNo);
  await destroyRow(ctx, PurchaseOrder, id, 'Purchase order not found');
  await audit(ctx, 'delete', 'purchase_order', id, { po_no: po.poNo }, null);
  return { id };
}
async function summary(ctx, perms, q) {
  const { where, and } = scopedWhere(ctx, perms, q);
  if (and.length) where[Op.and] = and;
  const byStatus = await countBy(PurchaseOrder, where, 'status', ctx);
  const open = await PurchaseOrder.findAll({
    where: { ...where, status: { [Op.in]: ['draft', 'approved'] } },
    attributes: ['totalAmount'],
    ...t(ctx),
  });
  const rec = await PurchaseOrder.findAll({
    where: { ...where, status: 'received' },
    attributes: ['totalAmount'],
    ...t(ctx),
  });
  const sum = (rows) => rows.reduce((a, r) => a.plus(r.totalAmount), new Decimal(0)).toFixed(2);
  return {
    total: Object.values(byStatus).reduce((a, b) => a + b, 0),
    by_status: byStatus,
    open_amount: sum(open),
    received_amount: sum(rec),
  };
}
module.exports = { list, get, create, update, approve, cancel, receive, remove, summary };
