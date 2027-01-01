const { assertNoDependents } = require('../../helpers/dependents');
const Decimal = require('decimal.js');
const { InventoryItem, StockMovement, PurchaseOrderLine } = require('../../db/models');
const { notFound, unprocessable, conflict } = require('../../../utils/lib/errors');
const { page, like, audit, scopeOf, needHostel, unique } = require('../../helpers/tenantSql');
const { clean, inScope, Op, destroyRow } = require('../../helpers/query');
const { t, lockRow, hostelMap, mustHostel, today } = require('../attendance/attendance.common');
const { nextNo } = require('../finance/finance.common');
const { applyMovement } = require('./stock.common');

const isLow = (i) =>
  new Decimal(i.minStock).gt(0) && new Decimal(i.currentStock).lte(new Decimal(i.minStock));
const dto = (i, hm) => ({
  id: i.id,
  hostel_id: i.hostelId,
  hostel_name: hm.get(i.hostelId) || null,
  code: i.code,
  name: i.name,
  category: i.category,
  unit: i.unit,
  min_stock: i.minStock,
  current_stock: i.currentStock,
  unit_cost: i.unitCost,
  stock_value: new Decimal(i.currentStock).times(i.unitCost).toFixed(2),
  is_low: isLow(i),
  is_active: i.isActive,
  created_at: i.created_at,
});
const decorate = async (ctx, rows) => {
  const hm = await hostelMap(ctx, [...new Set(rows.map((r) => r.hostelId))]);
  return rows.map((r) => dto(r, hm));
};
function scopedWhere(ctx, perms, q) {
  const where = clean({ organizationId: ctx.organizationId, hostelId: q.hostelId });
  const and = [];
  const ids = scopeOf(perms, 'inventory_item.view');
  if (ids) and.push({ hostelId: inScope(ids) });
  return { where, and };
}
async function list(ctx, perms, q) {
  const { limit, off, page: p } = page(q);
  const { where, and } = scopedWhere(ctx, perms, q);
  if (q.category) where.category = q.category;
  if (q.active) where.isActive = ['1', 'true'].includes(q.active);
  const l = like(q.q);
  if (l) and.push({ [Op.or]: [{ name: { [Op.iLike]: l } }, { code: { [Op.iLike]: l } }] });
  if (q.lowStock) {
    const s = InventoryItem.sequelize;
    and.push(s.where(s.col('current_stock'), Op.lte, s.col('min_stock')), {
      minStock: { [Op.gt]: 0 },
    });
  }
  if (and.length) where[Op.and] = and;
  const { rows, count } = await InventoryItem.findAndCountAll({
    where,
    order: [['name', 'ASC']],
    limit,
    offset: off,
    ...t(ctx),
  });
  return { rows: await decorate(ctx, rows), meta: { page: p, limit, total: count } };
}
async function must(ctx, id, lock) {
  const i = await InventoryItem.findOne({
    where: { id, organizationId: ctx.organizationId },
    ...(lock ? lockRow(ctx) : t(ctx)),
  });
  if (!i) throw notFound('Item not found');
  return i;
}
async function get(ctx, perms, id) {
  const i = await must(ctx, id);
  needHostel(perms, 'inventory_item.view', i.hostelId);
  return (await decorate(ctx, [i]))[0];
}
async function create(ctx, perms, d) {
  needHostel(perms, 'inventory_item.add', d.hostelId);
  await mustHostel(ctx, d.hostelId);
  const code = d.code || (await nextNo(ctx, 'inventory_item', 'ITM'));
  const item = await unique(
    () =>
      InventoryItem.create(
        {
          organizationId: ctx.organizationId,
          hostelId: d.hostelId,
          code,
          name: d.name,
          category: d.category,
          unit: d.unit,
          minStock: d.minStock,
          currentStock: '0.000',
          unitCost: d.unitCost,
          isActive: true,
          createdBy: ctx.userId,
        },
        t(ctx),
      ),
    'An item with this code already exists',
  );
  if (d.openingStock && new Decimal(d.openingStock).gt(0))
    await applyMovement(ctx, item, {
      type: 'in',
      delta: d.openingStock,
      reason: 'Opening stock',
      movedOn: today(),
    });
  await audit(ctx, 'create', 'inventory_item', item.id, null, { code, name: d.name });
  return (await decorate(ctx, [item]))[0];
}
async function update(ctx, perms, id, d) {
  const i = await must(ctx, id, true);
  needHostel(perms, 'inventory_item.edit', i.hostelId);
  const before = (await decorate(ctx, [i]))[0];
  await i.update(d, t(ctx));
  await audit(ctx, 'update', 'inventory_item', id, before, d);
  return (await decorate(ctx, [i]))[0];
}
async function remove(ctx, perms, id) {
  const i = await must(ctx, id, true);
  needHostel(perms, 'inventory_item.delete', i.hostelId);
  await assertNoDependents(ctx, 'inventory_item', id, i.name);
  await destroyRow(ctx, InventoryItem, id, 'Item not found');
  await audit(ctx, 'delete', 'inventory_item', id, { code: i.code }, null);
  return { id };
}
const mdto = (m, items, hm) => {
  const it = items.get(m.itemId);
  return {
    id: m.id,
    hostel_id: m.hostelId,
    hostel_name: hm.get(m.hostelId) || null,
    item_id: m.itemId,
    item_code: it?.code || null,
    item_name: it?.name || null,
    unit: it?.unit || null,
    type: m.type,
    quantity: m.quantity,
    balance_after: m.balanceAfter,
    unit_cost: m.unitCost,
    reference: m.reference,
    reason: m.reason,
    moved_on: m.movedOn,
    purchase_order_id: m.purchaseOrderId,
    reverses_movement_id: m.reversesMovementId,
    created_at: m.created_at,
  };
};
async function decorateMoves(ctx, rows) {
  const ids = [...new Set(rows.map((r) => r.itemId))];
  const items = ids.length
    ? await InventoryItem.findAll({
        where: { organizationId: ctx.organizationId, id: { [Op.in]: ids } },
        attributes: ['id', 'code', 'name', 'unit'],
        paranoid: false,
        ...t(ctx),
      })
    : [];
  const hm = await hostelMap(ctx, [...new Set(rows.map((r) => r.hostelId))]);
  const im = new Map(items.map((i) => [i.id, i]));
  return rows.map((r) => mdto(r, im, hm));
}
/** in = stock received (needs .add); out / adjust = stock issued or corrected (needs .edit). */
async function stock(ctx, perms, id, d) {
  const i = await must(ctx, id, true);
  needHostel(perms, d.type === 'in' ? 'inventory_item.add' : 'inventory_item.edit', i.hostelId);
  if (!i.isActive) throw unprocessable('This item is inactive');
  const common = { reference: d.reference, reason: d.reason, movedOn: d.movedOn || today() };
  let delta;
  let unitCost;
  if (d.type === 'in') {
    delta = d.quantity;
    unitCost = d.unitCost ?? i.unitCost;
  } else if (d.type === 'out') {
    delta = new Decimal(d.quantity).neg();
    unitCost = i.unitCost;
  } else {
    delta = new Decimal(d.newStock).minus(i.currentStock);
    unitCost = i.unitCost;
    if (delta.isZero()) throw unprocessable('Stock is already at that level');
  }
  const m = await applyMovement(ctx, i, { type: d.type, delta, unitCost, ...common });
  if (d.type === 'in' && d.unitCost !== undefined) await i.update({ unitCost: d.unitCost }, t(ctx));
  await audit(ctx, 'stock_' + d.type, 'inventory_item', id, null, {
    quantity: m.quantity,
    balance_after: m.balanceAfter,
  });
  return { item: (await decorate(ctx, [i]))[0], movement: (await decorateMoves(ctx, [m]))[0] };
}
async function movements(ctx, perms, q) {
  const { limit, off, page: p } = page(q);
  const where = clean({
    organizationId: ctx.organizationId,
    hostelId: q.hostelId,
    itemId: q.itemId,
    type: q.type,
  });
  const and = [];
  const ids = scopeOf(perms, 'inventory_item.view');
  if (ids) and.push({ hostelId: inScope(ids) });
  if (q.from) and.push({ movedOn: { [Op.gte]: q.from } });
  if (q.to) and.push({ movedOn: { [Op.lte]: q.to } });
  if (and.length) where[Op.and] = and;
  const { rows, count } = await StockMovement.findAndCountAll({
    where,
    order: [
      ['moved_on', 'DESC'],
      ['created_at', 'DESC'],
    ],
    limit,
    offset: off,
    ...t(ctx),
  });
  return { rows: await decorateMoves(ctx, rows), meta: { page: p, limit, total: count } };
}
/** Corrections are new ledger rows: a reversal undoes one movement (once) and keeps the original visible. */
async function reverse(ctx, perms, movementId, d) {
  const m = await StockMovement.findOne({
    where: { id: movementId, organizationId: ctx.organizationId },
    ...t(ctx),
  });
  if (!m) throw notFound('Movement not found');
  needHostel(perms, 'inventory_item.delete', m.hostelId);
  if (m.type === 'reversal') throw unprocessable('A reversal cannot be reversed');
  const item = await must(ctx, m.itemId, true); // lock first so two reversals of the same row queue up
  const done = await StockMovement.findOne({
    where: { organizationId: ctx.organizationId, reversesMovementId: m.id },
    attributes: ['id'],
    ...t(ctx),
  });
  if (done) throw conflict('This movement has already been reversed');
  const r = await applyMovement(ctx, item, {
    type: 'reversal',
    delta: new Decimal(m.quantity).neg(),
    unitCost: m.unitCost,
    reason: d.reason,
    reference: m.reference,
    movedOn: today(),
    reversesMovementId: m.id,
    purchaseOrderId: m.purchaseOrderId,
  });
  await audit(
    ctx,
    'reverse',
    'stock_movement',
    m.id,
    { quantity: m.quantity },
    { reason: d.reason },
  );
  return (await decorateMoves(ctx, [r]))[0];
}
async function summary(ctx, perms, q) {
  const { where, and } = scopedWhere(ctx, perms, q);
  if (and.length) where[Op.and] = and;
  const items = await InventoryItem.findAll({ where, ...t(ctx) });
  const active = items.filter((i) => i.isActive);
  const low = active.filter(isLow);
  const value = active.reduce(
    (a, i) => a.plus(new Decimal(i.currentStock).times(i.unitCost)),
    new Decimal(0),
  );
  const byCategory = {};
  for (const i of active) byCategory[i.category] = (byCategory[i.category] || 0) + 1;
  const hm = await hostelMap(ctx, [...new Set(low.map((i) => i.hostelId))]);
  return {
    total: items.length,
    active: active.length,
    low_stock: low.length,
    out_of_stock: active.filter((i) => new Decimal(i.currentStock).isZero()).length,
    stock_value: value.toFixed(2),
    by_category: byCategory,
    low_items: low.slice(0, 8).map((i) => dto(i, hm)),
  };
}
module.exports = { list, get, create, update, remove, stock, movements, reverse, summary };
