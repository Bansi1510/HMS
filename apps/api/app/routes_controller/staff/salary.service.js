// Salary slips. Money is NUMERIC in the DB and decimal.js here. Net = base x paidDays / workingDays + allowances - deductions
// (2 dp, half-up). paidDays = present + 0.5 x half-day + paid leave; unmarked days are unpaid; days before the joining date are not counted.
// draft -> approved -> paid. A paid slip is immutable: the only correction is a reversal (status "reversed" with a reason).
const Decimal = require('decimal.js');
const { SalarySlip, StaffMember, StaffAttendance } = require('../../db/models');
const { notFound, unprocessable } = require('../../../utils/lib/errors');
const { page, like, audit, scopeOf, needHostel, unique } = require('../../helpers/tenantSql');
const { clean, inScope, Op } = require('../../helpers/query');
const { t, lockRow, hostelMap, mustHostel } = require('../attendance/attendance.common');
const { WEIGHT } = require('./staffAttendance.service');
const { activeStaff, monthStart, monthEnd, daysInMonth, thisMonth } = require('./staff.common');

Decimal.set({ rounding: Decimal.ROUND_HALF_UP });
const LIVE = { [Op.notIn]: ['cancelled', 'reversed'] };

function net(base, paid, working, allowances, deductions) {
  return new Decimal(base)
    .mul(paid)
    .div(working)
    .toDecimalPlaces(2)
    .plus(allowances)
    .minus(deductions);
}
const dto = (s, sm) => {
  const st = sm?.get(s.staffId);
  return {
    id: s.id,
    hostel_id: s.hostelId,
    staff_id: s.staffId,
    staff_name: st?.fullName || null,
    employee_code: st?.employeeCode || null,
    designation: st?.designation || null,
    period: s.period,
    base_salary: s.baseSalary,
    working_days: s.workingDays,
    present_days: s.presentDays,
    allowances: s.allowances,
    deductions: s.deductions,
    net_amount: s.netAmount,
    status: s.status,
    approved_at: s.approvedAt,
    paid_at: s.paidAt,
    payment_mode: s.paymentMode,
    reference: s.reference,
    reason: s.reason,
  };
};
async function decorate(ctx, rows) {
  const ids = [...new Set(rows.map((r) => r.staffId))];
  const staff = ids.length
    ? await StaffMember.findAll({
        where: { organizationId: ctx.organizationId, id: { [Op.in]: ids } },
        attributes: ['id', 'fullName', 'employeeCode', 'designation'],
        paranoid: false,
        ...t(ctx),
      })
    : [];
  const sm = new Map(staff.map((s) => [s.id, s]));
  return rows.map((r) => dto(r, sm));
}
async function list(ctx, perms, q) {
  const { limit, off, page: p } = page(q);
  const where = clean({
    organizationId: ctx.organizationId,
    hostelId: q.hostelId || undefined,
    period: q.period || undefined,
    status: q.status || undefined,
    staffId: q.staffId || undefined,
  });
  const and = [];
  const ids = scopeOf(perms, 'salary.view');
  if (ids) and.push({ hostelId: inScope(ids) });
  const l = like(q.q);
  if (l) {
    const m = await StaffMember.findAll({
      where: {
        organizationId: ctx.organizationId,
        [Op.or]: [{ fullName: { [Op.iLike]: l } }, { employeeCode: { [Op.iLike]: l } }],
      },
      attributes: ['id'],
      paranoid: false,
      limit: 500,
      ...t(ctx),
    });
    and.push({ staffId: { [Op.in]: m.map((x) => x.id) } });
  }
  if (and.length) where[Op.and] = and;
  const { rows, count } = await SalarySlip.findAndCountAll({
    where,
    order: [
      ['period', 'DESC'],
      ['created_at', 'DESC'],
    ],
    limit,
    offset: off,
    ...t(ctx),
  });
  const payable = await SalarySlip.sum('netAmount', {
    where: { ...where, status: { [Op.in]: ['draft', 'approved', 'paid'] } },
    ...t(ctx),
  });
  const paid = await SalarySlip.sum('netAmount', {
    where: { ...where, status: 'paid' },
    ...t(ctx),
  });
  return {
    rows: await decorate(ctx, rows),
    meta: { page: p, limit, total: count },
    totals: {
      payable: new Decimal(payable || 0).toFixed(2),
      paid: new Decimal(paid || 0).toFixed(2),
    },
  };
}
async function must(ctx, id, lock) {
  const s = await SalarySlip.findOne({
    where: { id, organizationId: ctx.organizationId },
    ...(lock ? lockRow(ctx) : t(ctx)),
  });
  if (!s) throw notFound('Salary slip not found');
  return s;
}
/** Builds a draft slip for every active staff member of the hostel that has none for the month yet. */
async function generate(ctx, perms, d) {
  needHostel(perms, 'salary.add', d.hostelId);
  await mustHostel(ctx, d.hostelId);
  if (d.period > thisMonth()) throw unprocessable('Salary cannot be generated for a future month');
  const from = monthStart(d.period);
  const to = monthEnd(d.period);
  const total = daysInMonth(d.period);
  const staff = (await activeStaff(ctx, d.hostelId)).filter((s) => s.joiningDate <= to);
  const have = await SalarySlip.findAll({
    where: { organizationId: ctx.organizationId, period: d.period, status: LIVE },
    attributes: ['staffId'],
    ...t(ctx),
  });
  const skip = new Set(have.map((h) => h.staffId));
  const marks = await StaffAttendance.findAll({
    where: {
      organizationId: ctx.organizationId,
      hostelId: d.hostelId,
      attendanceDate: { [Op.between]: [from, to] },
    },
    ...t(ctx),
  });
  let created = 0;
  for (const s of staff) {
    if (skip.has(s.id)) continue;
    const startDay = s.joiningDate > from ? Number(s.joiningDate.slice(8, 10)) : 1;
    const working = total - startDay + 1;
    const paid = marks.filter((m) => m.staffId === s.id).reduce((a, m) => a + WEIGHT[m.status], 0);
    const slip = await unique(
      () =>
        SalarySlip.create(
          {
            organizationId: ctx.organizationId,
            hostelId: d.hostelId,
            staffId: s.id,
            period: d.period,
            baseSalary: s.baseSalary,
            workingDays: working,
            presentDays: Math.min(paid, working),
            allowances: '0.00',
            deductions: '0.00',
            netAmount: net(s.baseSalary, Math.min(paid, working), working, 0, 0).toFixed(2),
            status: 'draft',
            createdBy: ctx.userId,
          },
          t(ctx),
        ),
      'A salary slip already exists for this month',
    );
    if (slip) created++;
  }
  if (created)
    await audit(ctx, 'generate', 'salary', d.hostelId, null, { period: d.period, created });
  return { created, skipped: staff.length - created, period: d.period };
}
async function update(ctx, perms, id, d) {
  const s = await must(ctx, id, true);
  needHostel(perms, 'salary.edit', s.hostelId);
  if (s.status !== 'draft') throw unprocessable('Only draft slips can be edited');
  const allowances = d.allowances ?? s.allowances;
  const deductions = d.deductions ?? s.deductions;
  const n = net(s.baseSalary, s.presentDays, s.workingDays, allowances, deductions);
  if (n.isNegative()) throw unprocessable('Deductions are more than the salary earned');
  const before = (await decorate(ctx, [s]))[0];
  await s.update({ allowances, deductions, netAmount: n.toFixed(2) }, t(ctx));
  await audit(ctx, 'update', 'salary', id, before, d);
  return (await decorate(ctx, [s]))[0];
}
async function move(ctx, perms, id, { key, from, to, patch, name, action, alt }) {
  const s = await must(ctx, id, true);
  if (alt && !perms.can(key, { hostelId: s.hostelId })) needHostel(perms, alt, s.hostelId);
  else if (!alt) needHostel(perms, key, s.hostelId);
  if (!from.includes(s.status)) throw unprocessable(`A ${s.status} slip cannot be ${name}`);
  const before = (await decorate(ctx, [s]))[0];
  await s.update(patch(), t(ctx));
  await audit(
    ctx,
    action,
    'salary',
    id,
    { status: before.status },
    { status: s.status, ...patch() },
  );
  return (await decorate(ctx, [s]))[0];
}
const approve = (ctx, perms, id) =>
  move(ctx, perms, id, {
    key: 'salary.approve',
    from: ['draft'],
    name: 'approved',
    action: 'approve',
    patch: () => ({ status: 'approved', approvedBy: ctx.userId, approvedAt: new Date() }),
  });
const pay = (ctx, perms, id, d) =>
  move(ctx, perms, id, {
    key: 'salary.approve',
    from: ['approved'],
    name: 'paid',
    action: 'pay',
    patch: () => ({
      status: 'paid',
      paidAt: new Date(),
      paymentMode: d.mode,
      reference: d.reference || null,
    }),
  });
const cancel = (ctx, perms, id, d) =>
  move(ctx, perms, id, {
    key: 'salary.edit',
    from: ['draft', 'approved'],
    name: 'cancelled',
    action: 'cancel',
    patch: () => ({ status: 'cancelled', reason: d.reason }),
  });
/** Reversal of a paid slip (needs salary.delete, or salary.approve). The row is kept, marked reversed. */
const reverse = (ctx, perms, id, d) =>
  move(ctx, perms, id, {
    key: 'salary.delete',
    alt: 'salary.approve',
    from: ['paid'],
    name: 'reversed',
    action: 'reverse',
    patch: () => ({ status: 'reversed', reason: d.reason }),
  });
module.exports = { list, generate, update, approve, pay, cancel, reverse };
