// Analytical blocks shared by the per-hostel and the organization dashboards: fee ageing and defaulters, billed vs
// collected, payment modes, expense categories, absentees, mess and visitors.
// Every block is gated by its own dashboard right: `allow('finance')` returns the where-fragment the caller may read
// ({ hostelId } for one hostel, {} for org-wide, { hostelId: in(ids) } for hostel-scoped roles) or null = not allowed,
// and a block that is not allowed is never computed nor returned.
const { Op, fn, col } = require('sequelize');
const Decimal = require('decimal.js');
const {
  FeeInvoice,
  FeePayment,
  Expense,
  Student,
  AttendanceRecord,
  MessSubscription,
  MessPlan,
  MessAttendance,
  Visitor,
} = require('../../db/models');
const { lastMonths, rangeStart } = require('../../helpers/months');

const ymd = (d) => d.toISOString().slice(0, 10);
const addDays = (s, k) => ymd(new Date(Date.parse(s) + k * 86400000));
const D = (v) => new Decimal(v || 0);
const names = async (ctx, ids) => {
  if (!ids.length) return new Map();
  const rows = await Student.findAll({
    where: { organizationId: ctx.organizationId, id: [...new Set(ids)] },
    attributes: ['id', 'fullName', 'admissionNo'],
    paranoid: false,
    transaction: ctx.transaction,
  });
  return new Map(rows.map((s) => [s.id, s]));
};

async function insights(ctx, allow, range = 'month') {
  const t = { transaction: ctx.transaction };
  const org = { organizationId: ctx.organizationId };
  const today = ymd(new Date());
  const since = rangeStart(range);
  const out = {};

  // ---- finance (dashboard.view_finance) ----
  const fin = allow('finance');
  if (fin) {
    const months = lastMonths(6);
    const billedRows = await FeeInvoice.findAll({
      where: {
        ...org,
        ...fin,
        status: { [Op.ne]: 'cancelled' },
        period: { [Op.in]: months.map((m) => m.ym) },
      },
      attributes: ['period', 'total'],
      raw: true,
      ...t,
    });
    const billedSeries = months.map((m) => ({
      label: m.label,
      amount: billedRows
        .filter((r) => r.period === m.ym)
        .reduce((a, r) => a.plus(r.total), D(0))
        .toFixed(2),
    }));
    const open = await FeeInvoice.findAll({
      where: { ...org, ...fin, status: { [Op.in]: ['open', 'partial'] } },
      attributes: ['studentId', 'total', 'paidAmount', 'dueDate'],
      raw: true,
      ...t,
    });
    const due = (r) => D(r.total).minus(r.paidAmount);
    const age = [
      { label: 'Not due', from: -Infinity, to: 0 },
      { label: '1-30 days', from: 1, to: 30 },
      { label: '31-60 days', from: 31, to: 60 },
      { label: '60+ days', from: 61, to: Infinity },
    ].map((b) => ({ label: b.label, count: 0, amount: D(0), b }));
    const byStudent = new Map();
    for (const r of open) {
      const days = Math.floor((Date.parse(today) - Date.parse(r.dueDate)) / 86400000);
      const bucket = age.find((x) => days >= x.b.from && days <= x.b.to) || age[0];
      bucket.count++;
      bucket.amount = bucket.amount.plus(due(r));
      if (days > 0) byStudent.set(r.studentId, (byStudent.get(r.studentId) || D(0)).plus(due(r)));
    }
    const top = [...byStudent.entries()].sort((a, b) => b[1].comparedTo(a[1])).slice(0, 5);
    const nm = await names(
      ctx,
      top.map(([id]) => id),
    );
    out.financeInsights = {
      billedSeries,
      ageing: age.map((x) => ({ label: x.label, count: x.count, amount: x.amount.toFixed(2) })),
      topDefaulters: top.map(([id, amt]) => ({
        student_id: id,
        name: nm.get(id)?.fullName || 'Student',
        admission_no: nm.get(id)?.admissionNo || null,
        amount: amt.toFixed(2),
      })),
    };
    const payRows = await FeePayment.findAll({
      where: { ...org, ...fin, kind: 'payment', created_at: { [Op.gte]: since } },
      attributes: ['mode', [fn('sum', col('amount')), 'v'], [fn('count', col('id')), 'n']],
      group: ['mode'],
      raw: true,
      ...t,
    });
    out.paymentModes = payRows
      .map((r) => ({ mode: r.mode, amount: D(r.v).toFixed(2), count: Number(r.n) }))
      .sort((a, b) => D(b.amount).comparedTo(D(a.amount)));
    const expRows = await Expense.findAll({
      where: { ...org, ...fin, status: 'approved', expenseDate: { [Op.gte]: ymd(since) } },
      attributes: ['category', [fn('sum', col('amount')), 'v']],
      group: ['category'],
      raw: true,
      ...t,
    });
    out.expenseCategories = expRows
      .map((r) => ({ category: r.category, amount: D(r.v).toFixed(2) }))
      .sort((a, b) => D(b.amount).comparedTo(D(a.amount)));
  }

  // ---- attendance (dashboard.view_attendance): most absences in the last 7 days ----
  const att = allow('attendance');
  if (att) {
    const rows = await AttendanceRecord.findAll({
      where: {
        ...org,
        ...att,
        status: 'absent',
        attendanceDate: { [Op.gte]: addDays(today, -6) },
      },
      attributes: ['studentId', [fn('count', col('id')), 'n']],
      group: ['student_id'],
      order: [[fn('count', col('id')), 'DESC']],
      limit: 5,
      raw: true,
      ...t,
    });
    const nm = await names(
      ctx,
      rows.map((r) => r.studentId),
    );
    out.absentees = rows.map((r) => ({
      student_id: r.studentId,
      name: nm.get(r.studentId)?.fullName || 'Student',
      admission_no: nm.get(r.studentId)?.admissionNo || null,
      days: Number(r.n),
    }));
  }

  // ---- mess (dashboard.view_mess) ----
  const mess = allow('mess');
  if (mess) {
    const subs = await MessSubscription.findAll({
      where: { ...org, ...mess, status: 'active' },
      attributes: ['planId'],
      raw: true,
      ...t,
    });
    const plans = subs.length
      ? await MessPlan.findAll({
          where: { ...org, id: [...new Set(subs.map((s) => s.planId))] },
          attributes: ['id', 'name', 'monthlyPrice'],
          paranoid: false,
          ...t,
        })
      : [];
    const p = new Map(plans.map((x) => [x.id, x]));
    const per = {};
    let revenue = D(0);
    for (const s of subs) {
      const pl = p.get(s.planId);
      if (!pl) continue;
      per[pl.name] = (per[pl.name] || 0) + 1;
      revenue = revenue.plus(pl.monthlyPrice);
    }
    const meals = await MessAttendance.findAll({
      where: { ...org, ...mess, mealDate: today },
      attributes: ['meal', [fn('count', col('id')), 'n']],
      group: ['meal'],
      raw: true,
      ...t,
    });
    out.mess = {
      subscribers: subs.length,
      monthlyRevenue: revenue.toFixed(2),
      byPlan: Object.entries(per).map(([name, n]) => ({ name, n })),
      today: Object.fromEntries(
        ['breakfast', 'lunch', 'snacks', 'dinner'].map((m) => [
          m,
          Number(meals.find((r) => r.meal === m)?.n || 0),
        ]),
      ),
    };
  }

  // ---- visitors (dashboard.view_visitors) ----
  const vis = allow('visitors');
  if (vis) {
    const start = new Date(`${today}T00:00:00.000Z`);
    out.visitors = {
      today: await Visitor.count({
        where: { ...org, ...vis, created_at: { [Op.gte]: start } },
        ...t,
      }),
      inside: await Visitor.count({ where: { ...org, ...vis, status: 'checked_in' }, ...t }),
      pending: await Visitor.count({ where: { ...org, ...vis, status: 'pending' }, ...t }),
    };
  }
  return out;
}
module.exports = { insights };
