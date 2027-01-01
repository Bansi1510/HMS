const { StaffAttendance, SalarySlip } = require('../../db/models');
const { unprocessable } = require('../../../utils/lib/errors');
const { audit, needHostel } = require('../../helpers/tenantSql');
const { Op } = require('../../helpers/query');
const { t, today, mustHostel } = require('../attendance/attendance.common');
const { activeStaff, monthStart, monthEnd, daysInMonth, locked } = require('./staff.common');

const hm5 = (v) => (v ? String(v).slice(0, 5) : null);
const WEIGHT = { present: 1, half_day: 0.5, leave: 1, absent: 0 };

async function roster(ctx, perms, q) {
  needHostel(perms, 'staff_attendance.view', q.hostelId);
  const h = await mustHostel(ctx, q.hostelId);
  const date = q.date || today();
  const staff = (await activeStaff(ctx, q.hostelId)).filter((s) => s.joiningDate <= date);
  const marks = await StaffAttendance.findAll({
    where: { organizationId: ctx.organizationId, hostelId: q.hostelId, attendanceDate: date },
    ...t(ctx),
  });
  const by = new Map(marks.map((m) => [m.staffId, m]));
  const rows = staff.map((s) => {
    const m = by.get(s.id);
    return {
      staff_id: s.id,
      name: s.fullName,
      employee_code: s.employeeCode,
      designation: s.designation,
      status: m?.status || null,
      check_in: hm5(m?.checkIn),
      check_out: hm5(m?.checkOut),
      remarks: m?.remarks || null,
    };
  });
  const count = (st) => rows.filter((r) => r.status === st).length;
  return {
    hostel: { id: h.id, name: h.name },
    date,
    rows,
    totals: {
      staff: rows.length,
      present: count('present'),
      half_day: count('half_day'),
      leave: count('leave'),
      absent: count('absent'),
      unmarked: rows.filter((r) => !r.status).length,
    },
  };
}
/** Upsert: first mark needs `staff_attendance.add`, changing an existing mark needs `.edit`. */
async function mark(ctx, perms, d) {
  needHostel(perms, 'staff_attendance.add', d.hostelId);
  await mustHostel(ctx, d.hostelId);
  if (d.date > today()) throw unprocessable('Attendance can only be marked for today or earlier');
  const staff = await activeStaff(
    ctx,
    d.hostelId,
    d.entries.map((e) => e.staffId),
  );
  const ok = new Map(staff.map((s) => [s.id, s]));
  for (const e of d.entries) {
    const s = ok.get(e.staffId);
    if (!s) throw unprocessable('A staff member is not active in this hostel');
    if (s.joiningDate > d.date) throw unprocessable(`${s.fullName} joined after this date`);
  }
  const period = d.date.slice(0, 7);
  const slip = await SalarySlip.count({
    where: {
      organizationId: ctx.organizationId,
      hostelId: d.hostelId,
      period,
      status: { [Op.in]: ['approved', 'paid'] },
    },
    ...t(ctx),
  });
  if (slip) throw locked();
  const existing = await StaffAttendance.findAll({
    where: {
      organizationId: ctx.organizationId,
      attendanceDate: d.date,
      staffId: { [Op.in]: [...ok.keys()] },
    },
    ...t(ctx),
  });
  const by = new Map(existing.map((m) => [m.staffId, m]));
  let added = 0;
  let changed = 0;
  for (const e of d.entries) {
    const row = by.get(e.staffId);
    const vals = {
      status: e.status,
      checkIn: e.checkIn ?? null,
      checkOut: e.checkOut ?? null,
      remarks: e.remarks ?? null,
      markedBy: ctx.userId,
    };
    if (!row) {
      await StaffAttendance.create(
        {
          organizationId: ctx.organizationId,
          hostelId: d.hostelId,
          staffId: e.staffId,
          attendanceDate: d.date,
          ...vals,
        },
        t(ctx),
      );
      added++;
    } else if (
      row.status !== vals.status ||
      hm5(row.checkIn) !== vals.checkIn ||
      hm5(row.checkOut) !== vals.checkOut ||
      (row.remarks || null) !== vals.remarks
    ) {
      needHostel(perms, 'staff_attendance.edit', d.hostelId);
      await row.update(vals, t(ctx));
      changed++;
    }
  }
  if (added || changed)
    await audit(ctx, 'mark', 'staff_attendance', d.hostelId, null, {
      date: d.date,
      added,
      changed,
    });
  return { saved: added + changed, added, changed };
}
async function summary(ctx, perms, q) {
  needHostel(perms, 'staff_attendance.view', q.hostelId);
  await mustHostel(ctx, q.hostelId);
  const staff = await activeStaff(ctx, q.hostelId);
  const marks = await StaffAttendance.findAll({
    where: {
      organizationId: ctx.organizationId,
      hostelId: q.hostelId,
      attendanceDate: { [Op.between]: [monthStart(q.month), monthEnd(q.month)] },
    },
    ...t(ctx),
  });
  const rows = staff.map((s) => {
    const mine = marks.filter((m) => m.staffId === s.id);
    const n = (st) => mine.filter((m) => m.status === st).length;
    return {
      staff_id: s.id,
      name: s.fullName,
      employee_code: s.employeeCode,
      designation: s.designation,
      present: n('present'),
      half_day: n('half_day'),
      leave: n('leave'),
      absent: n('absent'),
      marked: mine.length,
      paid_days: mine.reduce((a, m) => a + WEIGHT[m.status], 0),
    };
  });
  return { month: q.month, days_in_month: daysInMonth(q.month), rows };
}
module.exports = { roster, mark, summary, WEIGHT };
