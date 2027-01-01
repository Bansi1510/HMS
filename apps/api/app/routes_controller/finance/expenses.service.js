const { assertNoDependents } = require('../../helpers/dependents');
const { Expense, Hostel } = require('../../db/models');
const { notFound, unprocessable, forbidden } = require('../../../utils/lib/errors');
const { page, like, audit, scopeOf } = require('../../helpers/tenantSql');
const { clean, inScope, Op, destroyRow } = require('../../helpers/query');
const { t, lockRow, needRow, hostelMap } = require('./finance.common');

const dto = (e, hm) => ({
  id: e.id,
  hostel_id: e.hostelId,
  hostel_name: hm?.get(e.hostelId) || null,
  category: e.category,
  title: e.title,
  vendor: e.vendor,
  amount: e.amount,
  expense_date: e.expenseDate,
  status: e.status,
  decided_at: e.decidedAt,
  decision_note: e.decisionNote,
  created_by: e.createdBy,
  created_at: e.created_at,
});
async function decorate(ctx, rows) {
  const hm = await hostelMap(
    ctx,
    rows.map((r) => r.hostelId),
  );
  return rows.map((r) => dto(r, hm));
}
async function list(ctx, perms, q) {
  const { limit, off, page: p } = page(q);
  const where = clean({
    organizationId: ctx.organizationId,
    category: q.category || undefined,
    status: ['pending', 'approved', 'rejected'].includes(q.status) ? q.status : undefined,
  });
  const and = [];
  const ids = scopeOf(perms, 'expense.view');
  if (q.hostelId) and.push({ hostelId: q.hostelId });
  if (ids) and.push({ hostelId: inScope(ids) });
  if (q.from) and.push({ expenseDate: { [Op.gte]: q.from } });
  if (q.to) and.push({ expenseDate: { [Op.lte]: q.to } });
  const l = like(q.q);
  if (l) and.push({ [Op.or]: [{ title: { [Op.iLike]: l } }, { vendor: { [Op.iLike]: l } }] });
  if (and.length) where[Op.and] = and;
  const { rows, count } = await Expense.findAndCountAll({
    where,
    order: [
      ['expense_date', 'DESC'],
      ['created_at', 'DESC'],
    ],
    limit,
    offset: off,
    ...t(ctx),
  });
  return { rows: await decorate(ctx, rows), meta: { page: p, limit, total: count } };
}
const must = async (ctx, id, lock) => {
  const e = await Expense.findOne({
    where: { id, organizationId: ctx.organizationId },
    ...(lock ? lockRow(ctx) : t(ctx)),
  });
  if (!e) throw notFound('Expense not found');
  return e;
};
async function create(ctx, perms, d) {
  needRow(perms, 'expense.add', d.hostelId);
  if (
    d.hostelId &&
    !(await Hostel.count({
      where: { id: d.hostelId, organizationId: ctx.organizationId },
      ...t(ctx),
    }))
  )
    throw unprocessable('Unknown hostel');
  const e = await Expense.create(
    { organizationId: ctx.organizationId, ...d, status: 'pending', createdBy: ctx.userId },
    t(ctx),
  );
  await audit(ctx, 'create', 'expense', e.id, null, d);
  return (await decorate(ctx, [e]))[0];
}
async function update(ctx, perms, id, d) {
  const e = await must(ctx, id, true);
  needRow(perms, 'expense.edit', e.hostelId);
  if (e.status !== 'pending') throw unprocessable('Only a pending expense can be edited');
  const before = dto(e);
  await e.update(d, t(ctx));
  await audit(ctx, 'update', 'expense', id, before, d);
  return (await decorate(ctx, [e]))[0];
}
async function remove(ctx, perms, id) {
  const e = await must(ctx, id, true);
  needRow(perms, 'expense.delete', e.hostelId);
  if (e.status !== 'pending') throw unprocessable('Only a pending expense can be deleted');
  await assertNoDependents(ctx, 'expense', id);
  await destroyRow(ctx, Expense, id, 'Expense not found');
  await audit(ctx, 'delete', 'expense', id, dto(e), null);
  return { id };
}
/** Maker-checker: nobody approves or rejects the expense they entered (an Organization Owner may). */
async function decide(ctx, perms, id, to, d) {
  const e = await must(ctx, id, true);
  needRow(perms, to === 'approved' ? 'expense.approve' : 'expense.reject', e.hostelId);
  if (e.status !== 'pending') throw unprocessable(`This expense is already ${e.status}`);
  if (e.createdBy === ctx.userId && !perms.isOwner)
    throw forbidden('You cannot decide an expense you entered yourself');
  await e.update(
    { status: to, decidedBy: ctx.userId, decidedAt: new Date(), decisionNote: d.note || null },
    t(ctx),
  );
  await audit(
    ctx,
    to === 'approved' ? 'approve' : 'reject',
    'expense',
    id,
    { status: 'pending' },
    { status: to, note: d.note },
  );
  return (await decorate(ctx, [e]))[0];
}
module.exports = {
  list,
  create,
  update,
  remove,
  approve: (c, p, id, d) => decide(c, p, id, 'approved', d),
  reject: (c, p, id, d) => decide(c, p, id, 'rejected', d),
};
