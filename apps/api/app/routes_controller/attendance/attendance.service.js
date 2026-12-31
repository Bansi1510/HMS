const { AttendanceRecord, LeaveRequest, Student } = require('../../db/models');
const { unprocessable } = require('../../../utils/lib/errors');
const { audit, needHostel, page } = require('../../helpers/tenantSql');
const { Op } = require('../../helpers/query');
const { t, today, addDays, daysBetween, studentMap, mustHostel } = require('./attendance.common');

const MAX_RANGE_DAYS = 92;
const dto = (r) => ({
  id: r.id,
  student_id: r.studentId,
  date: r.attendanceDate,
  status: r.status,
  note: r.note,
});
const approvedLeaveOn = (ctx, hostelId, date) =>
  LeaveRequest.findAll({
    where: {
      organizationId: ctx.organizationId,
      hostelId,
      status: 'approved',
      fromDate: { [Op.lte]: date },
      toDate: { [Op.gte]: date },
    },
    attributes: ['studentId'],
    ...t(ctx),
  });
const activeStudents = (ctx, hostelId) =>
  Student.findAll({
    where: { organizationId: ctx.organizationId, hostelId, status: 'active' },
    attributes: ['id', 'fullName', 'admissionNo'],
    order: [['full_name', 'ASC']],
    ...t(ctx),
  });

/** The day's roll call for one hostel: every active student, today's mark if any, and whether an approved leave covers the day. */
async function roster(ctx, perms, q) {
  needHostel(perms, 'attendance.view', q.hostelId);
  const h = await mustHostel(ctx, q.hostelId);
  const date = q.date || today();
  const students = await activeStudents(ctx, q.hostelId);
  const marks = await AttendanceRecord.findAll({
    where: { organizationId: ctx.organizationId, hostelId: q.hostelId, attendanceDate: date },
    ...t(ctx),
  });
  const byStudent = new Map(marks.map((m) => [m.studentId, m]));
  const onLeave = new Set((await approvedLeaveOn(ctx, q.hostelId, date)).map((l) => l.studentId));
  const rows = students.map((s) => {
    const m = byStudent.get(s.id);
    return {
      student_id: s.id,
      name: s.fullName,
      admission_no: s.admissionNo,
      status: m?.status || null,
      note: m?.note || null,
      on_leave: onLeave.has(s.id),
    };
  });
  const count = (k) => rows.filter((r) => r.status === k).length;
  return {
    hostel: { id: h.id, name: h.name },
    date,
    rows,
    totals: {
      students: rows.length,
      marked: rows.filter((r) => r.status).length,
      present: count('present'),
      absent: count('absent'),
      late: count('late'),
      leave: count('leave'),
    },
  };
}

/** Saves a (possibly partial) roll call. Marking is allowed for today or the past only; changing an existing mark needs attendance.edit. */
async function mark(ctx, perms, d) {
  needHostel(perms, 'attendance.add', d.hostelId);
  await mustHostel(ctx, d.hostelId);
  if (d.date > today()) throw unprocessable('Attendance cannot be marked for a future date');
  const ids = d.entries.map((e) => e.studentId);
  if (new Set(ids).size !== ids.length) throw unprocessable('A student appears more than once');
  const students = await studentMap(ctx, ids);
  for (const id of ids) {
    const s = students.get(id);
    if (!s || s.hostelId !== d.hostelId || s.status !== 'active')
      throw unprocessable('Every student must be an active student of this hostel');
  }
  const onLeave = new Set((await approvedLeaveOn(ctx, d.hostelId, d.date)).map((l) => l.studentId));
  for (const e of d.entries)
    if (e.status === 'leave' && !onLeave.has(e.studentId))
      throw unprocessable('"On leave" needs an approved leave covering this date');
  const existing = await AttendanceRecord.findAll({
    where: {
      organizationId: ctx.organizationId,
      attendanceDate: d.date,
      studentId: { [Op.in]: ids },
    },
    ...t(ctx),
  });
  const ex = new Map(existing.map((r) => [r.studentId, r]));
  const changes = d.entries.filter((e) => {
    const r = ex.get(e.studentId);
    return r && (r.status !== e.status || (r.note || null) !== (e.note || null));
  });
  if (changes.length) needHostel(perms, 'attendance.edit', d.hostelId);
  let created = 0;
  let updated = 0;
  for (const e of d.entries) {
    const r = ex.get(e.studentId);
    if (!r) {
      await AttendanceRecord.create(
        {
          organizationId: ctx.organizationId,
          hostelId: d.hostelId,
          studentId: e.studentId,
          attendanceDate: d.date,
          status: e.status,
          note: e.note || null,
          markedBy: ctx.userId,
        },
        t(ctx),
      );
      created++;
    } else if (changes.includes(e)) {
      await r.update({ status: e.status, note: e.note || null, markedBy: ctx.userId }, t(ctx));
      updated++;
    }
  }
  await audit(ctx, 'mark', 'attendance', d.hostelId, null, { date: d.date, created, updated });
  return { saved: created + updated, created, updated, date: d.date };
}

/** Per-student counts for a date range (max 92 days) and the attendance percentage (present + late of days marked). */
async function summary(ctx, perms, q) {
  needHostel(perms, 'attendance.view', q.hostelId);
  if (q.to < q.from) throw unprocessable('"To" must not be before "from"');
  if (daysBetween(q.from, q.to) > MAX_RANGE_DAYS)
    throw unprocessable(`Choose a range of at most ${MAX_RANGE_DAYS} days`);
  await mustHostel(ctx, q.hostelId);
  const rows = await AttendanceRecord.findAll({
    where: {
      organizationId: ctx.organizationId,
      hostelId: q.hostelId,
      attendanceDate: { [Op.between]: [q.from, q.to] },
    },
    attributes: ['studentId', 'status'],
    ...t(ctx),
  });
  const by = new Map();
  for (const r of rows) {
    const c = by.get(r.studentId) || { present: 0, absent: 0, late: 0, leave: 0 };
    c[r.status]++;
    by.set(r.studentId, c);
  }
  const students = await activeStudents(ctx, q.hostelId);
  const out = students.map((s) => {
    const c = by.get(s.id) || { present: 0, absent: 0, late: 0, leave: 0 };
    const marked = c.present + c.absent + c.late + c.leave;
    const counted = marked - c.leave; // approved leave days are neither attended nor missed
    return {
      student_id: s.id,
      name: s.fullName,
      admission_no: s.admissionNo,
      ...c,
      marked,
      percentage: counted ? Math.round(((c.present + c.late) / counted) * 1000) / 10 : null,
    };
  });
  return { from: q.from, to: q.to, rows: out };
}

/** One student's day-by-day history. */
async function records(ctx, perms, q) {
  const s = (await studentMap(ctx, [q.studentId])).get(q.studentId);
  if (!s) throw unprocessable('Unknown student');
  needHostel(perms, 'attendance.view', s.hostelId);
  const to = q.to || today();
  const from = q.from || addDays(to, -30);
  const { limit, off, page: p } = page({ limit: 100 });
  const { rows, count } = await AttendanceRecord.findAndCountAll({
    where: {
      organizationId: ctx.organizationId,
      studentId: q.studentId,
      attendanceDate: { [Op.between]: [from, to] },
    },
    order: [['attendance_date', 'DESC']],
    limit,
    offset: off,
    ...t(ctx),
  });
  return { rows: rows.map(dto), meta: { page: p, limit, total: count } };
}
module.exports = { roster, mark, summary, records };
