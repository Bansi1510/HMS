const { MessAttendance, MessSubscription, MessPlan, LeaveRequest } = require('../../db/models');
const { unprocessable } = require('../../../utils/lib/errors');
const { audit, needHostel } = require('../../helpers/tenantSql');
const { Op } = require('../../helpers/query');
const {
  t,
  today,
  daysBetween,
  studentMap,
  mustHostel,
} = require('../attendance/attendance.common');

const FLAG = {
  breakfast: 'hasBreakfast',
  lunch: 'hasLunch',
  snacks: 'hasSnacks',
  dinner: 'hasDinner',
};
const MAX_RANGE_DAYS = 31;

/** Students whose running subscription covers this meal on this date. */
async function eligible(ctx, hostelId, date, meal) {
  const subs = await MessSubscription.findAll({
    where: {
      organizationId: ctx.organizationId,
      hostelId,
      status: 'active',
      fromDate: { [Op.lte]: date },
      [Op.or]: [{ toDate: null }, { toDate: { [Op.gte]: date } }],
    },
    ...t(ctx),
  });
  const plans = await MessPlan.findAll({
    where: {
      organizationId: ctx.organizationId,
      id: { [Op.in]: [...new Set(subs.map((s) => s.planId))] },
    },
    paranoid: false,
    ...t(ctx),
  });
  const ok = new Set(plans.filter((p) => p[FLAG[meal]]).map((p) => p.id));
  return subs.filter((s) => ok.has(s.planId)).map((s) => s.studentId);
}
async function roster(ctx, perms, q) {
  needHostel(perms, 'mess_attendance.view', q.hostelId);
  const h = await mustHostel(ctx, q.hostelId);
  const date = q.date || today();
  const ids = await eligible(ctx, q.hostelId, date, q.meal);
  const sm = await studentMap(ctx, ids);
  const marks = await MessAttendance.findAll({
    where: {
      organizationId: ctx.organizationId,
      hostelId: q.hostelId,
      mealDate: date,
      meal: q.meal,
    },
    ...t(ctx),
  });
  const taken = new Set(marks.map((m) => m.studentId));
  const leaves = await LeaveRequest.findAll({
    where: {
      organizationId: ctx.organizationId,
      hostelId: q.hostelId,
      status: 'approved',
      fromDate: { [Op.lte]: date },
      toDate: { [Op.gte]: date },
    },
    attributes: ['studentId'],
    ...t(ctx),
  });
  const onLeave = new Set(leaves.map((l) => l.studentId));
  const rows = ids
    .map((id) => sm.get(id))
    .filter((s) => s && s.status === 'active')
    .sort((a, b) => a.fullName.localeCompare(b.fullName))
    .map((s) => ({
      student_id: s.id,
      name: s.fullName,
      admission_no: s.admissionNo,
      taken: taken.has(s.id),
      on_leave: onLeave.has(s.id),
    }));
  return {
    hostel: { id: h.id, name: h.name },
    date,
    meal: q.meal,
    rows,
    totals: { subscribers: rows.length, taken: rows.filter((r) => r.taken).length },
  };
}
async function mark(ctx, perms, d) {
  needHostel(perms, 'mess_attendance.add', d.hostelId);
  await mustHostel(ctx, d.hostelId);
  if (d.date > today()) throw unprocessable('Meals can only be marked for today or earlier');
  const ok = new Set(await eligible(ctx, d.hostelId, d.date, d.meal));
  const bad = d.entries.find((e) => !ok.has(e.studentId));
  if (bad) throw unprocessable('A student is not subscribed to this meal on that date');
  const existing = await MessAttendance.findAll({
    where: {
      organizationId: ctx.organizationId,
      hostelId: d.hostelId,
      mealDate: d.date,
      meal: d.meal,
    },
    ...t(ctx),
  });
  const byStudent = new Map(existing.map((m) => [m.studentId, m]));
  let added = 0;
  let removed = 0;
  for (const e of d.entries) {
    const row = byStudent.get(e.studentId);
    if (e.taken && !row) {
      await MessAttendance.create(
        {
          organizationId: ctx.organizationId,
          hostelId: d.hostelId,
          studentId: e.studentId,
          mealDate: d.date,
          meal: d.meal,
          markedBy: ctx.userId,
        },
        t(ctx),
      );
      added++;
    } else if (!e.taken && row) {
      needHostel(perms, 'mess_attendance.edit', d.hostelId);
      await row.destroy(t(ctx));
      removed++;
    }
  }
  if (added || removed)
    await audit(ctx, 'mark', 'mess_attendance', d.hostelId, null, {
      date: d.date,
      meal: d.meal,
      added,
      removed,
    });
  return { saved: added + removed, added, removed };
}
/** Per day: subscribers and how many took each meal. */
async function summary(ctx, perms, q) {
  needHostel(perms, 'mess_attendance.view', q.hostelId);
  await mustHostel(ctx, q.hostelId);
  if (q.to < q.from) throw unprocessable('"To" must not be before "from"');
  if (daysBetween(q.from, q.to) > MAX_RANGE_DAYS)
    throw unprocessable(`Choose at most ${MAX_RANGE_DAYS} days`);
  const rows = await MessAttendance.findAll({
    attributes: ['mealDate', 'meal', [MessAttendance.sequelize.fn('count', '*'), 'n']],
    where: {
      organizationId: ctx.organizationId,
      hostelId: q.hostelId,
      mealDate: { [Op.between]: [q.from, q.to] },
    },
    group: ['meal_date', 'meal'],
    raw: true,
    ...t(ctx),
  });
  const days = new Map();
  for (const r of rows) {
    const k = r.meal_date || r.mealDate;
    if (!days.has(k)) days.set(k, { date: k, breakfast: 0, lunch: 0, snacks: 0, dinner: 0 });
    days.get(k)[r.meal] = Number(r.n);
  }
  const list = [...days.values()].sort((a, b) => (a.date < b.date ? 1 : -1));
  const totals = { breakfast: 0, lunch: 0, snacks: 0, dinner: 0 };
  for (const d of list) for (const m of Object.keys(totals)) totals[m] += d[m];
  return { rows: list, totals };
}
module.exports = { roster, mark, summary };
