// Read-only ledger: money in (payments), money out (refunds, approved expenses) for a date range, with totals. Derived, never stored.
const { fn, col } = require('sequelize');
const { FeePayment, Expense } = require('../../db/models');
const { scopeOf } = require('../../helpers/tenantSql');
const { inScope, Op } = require('../../helpers/query');
const { t, studentMap, hostelMap, D, str } = require('./finance.common');

const total = async (Model, where, ctx) => {
  const [r] = await Model.findAll({
    attributes: [[fn('coalesce', fn('sum', col('amount')), 0), 'v']],
    where,
    raw: true,
    ...t(ctx),
  });
  return D(r.v);
};
async function ledger(ctx, perms, q) {
  const from = q.from || '1970-01-01';
  const to = q.to || '9999-12-31';
  const start = new Date(`${from}T00:00:00.000Z`);
  const end = new Date(new Date(`${to}T00:00:00.000Z`).getTime() + 86400000);
  const base = { organizationId: ctx.organizationId };
  const pay = { ...base, created_at: { [Op.gte]: start, [Op.lt]: end } };
  const ids = scopeOf(perms, 'fee_payment.view');
  const and = [];
  if (q.hostelId) and.push({ hostelId: q.hostelId });
  if (ids) and.push({ hostelId: inScope(ids) });
  if (and.length) pay[Op.and] = and;
  const showExpenses = perms.can('expense.view', { anyScope: true });
  const exp = { ...base, status: 'approved', expenseDate: { [Op.gte]: from, [Op.lte]: to } };
  const eids = scopeOf(perms, 'expense.view');
  const eand = [];
  if (q.hostelId) eand.push({ hostelId: q.hostelId });
  if (eids) eand.push({ hostelId: inScope(eids) });
  if (eand.length) exp[Op.and] = eand;

  const collected = await total(FeePayment, { ...pay, kind: 'payment' }, ctx);
  const refunded = await total(FeePayment, { ...pay, kind: 'refund' }, ctx);
  const spent = showExpenses ? await total(Expense, exp, ctx) : D(0);
  const payments = await FeePayment.findAll({
    where: pay,
    order: [['created_at', 'DESC']],
    limit: 300,
    ...t(ctx),
  });
  const expenses = showExpenses
    ? await Expense.findAll({
        where: exp,
        order: [['expense_date', 'DESC']],
        limit: 300,
        ...t(ctx),
      })
    : [];
  const sm = await studentMap(
    ctx,
    payments.map((p) => p.studentId),
  );
  const hm = await hostelMap(ctx, [
    ...payments.map((p) => p.hostelId),
    ...expenses.map((e) => e.hostelId),
  ]);
  const entries = [
    ...payments.map((p) => ({
      date: p.created_at,
      type: p.kind,
      ref: p.receiptNo,
      description:
        `${p.kind === 'payment' ? 'Fee received' : 'Refund'} — ${sm.get(p.studentId)?.name || ''}`.trim(),
      hostel_name: hm.get(p.hostelId) || null,
      mode: p.mode,
      credit: p.kind === 'payment' ? p.amount : '0.00',
      debit: p.kind === 'refund' ? p.amount : '0.00',
    })),
    ...expenses.map((e) => ({
      date: new Date(`${e.expenseDate}T00:00:00.000Z`),
      type: 'expense',
      ref: e.title,
      description: `${e.category}${e.vendor ? ` — ${e.vendor}` : ''}`,
      hostel_name: hm.get(e.hostelId) || null,
      mode: null,
      credit: '0.00',
      debit: e.amount,
    })),
  ].sort((a, b) => new Date(b.date) - new Date(a.date));
  return {
    summary: {
      collected: str(collected),
      refunded: str(refunded),
      expenses: str(spent),
      net: str(collected.minus(refunded).minus(spent)),
    },
    entries,
    truncated: payments.length === 300 || expenses.length === 300,
  };
}
module.exports = { ledger };
