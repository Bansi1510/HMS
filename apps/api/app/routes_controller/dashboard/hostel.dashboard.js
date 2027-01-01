// One hostel's dashboard. Sequelize models only. Every section is gated by the caller's right *for this hostel*
// (organization-wide rights count), so a hostel-scoped warden only gets the sections their role grants there.
const { Op, fn, col } = require('sequelize');
const Decimal = require('decimal.js');
const {
  Hostel,
  Bed,
  Room,
  RoomType,
  Student,
  BedAllocation,
  FeeInvoice,
  FeePayment,
  Fine,
  Expense,
  AttendanceRecord,
  LeaveRequest,
} = require('../../db/models');
const { needHostel } = require('../../helpers/tenantSql');
const { notFound } = require('../../../utils/lib/errors');
const { countBy } = require('../../helpers/query');
const { lastMonths, monthStart } = require('../../helpers/months');
const { insights } = require('./hostel.insights');
const { opsInsights } = require('./ops.insights');

const n = (v) => Number(v) || 0;
const ymd = (d) => d.toISOString().slice(0, 10);
const addDays = (s, k) => ymd(new Date(Date.parse(s) + k * 86400000));
const sum = async (Model, where, column, t) => {
  const [r] = await Model.findAll({
    attributes: [[fn('coalesce', fn('sum', col(column)), 0), 'v']],
    where,
    raw: true,
    ...t,
  });
  return new Decimal(r.v);
};

async function buildHostel(ctx, perms, hostelId, range = 'month') {
  needHostel(perms, 'dashboard.view', hostelId);
  const t = { transaction: ctx.transaction };
  const org = { organizationId: ctx.organizationId };
  const h = await Hostel.findOne({ where: { ...org, id: hostelId }, ...t });
  if (!h) throw notFound('Hostel not found');
  const can = (key) => perms.can(key, { hostelId });
  const today = ymd(new Date());
  const out = {
    generatedAt: new Date().toISOString(),
    hostel: { id: h.id, name: h.name, code: h.code, type: h.type, status: h.status },
  };

  if (can('dashboard.view_occupancy')) {
    const by = await countBy(Bed, { ...org, hostelId }, 'status', ctx);
    const c = Object.fromEntries(
      ['available', 'occupied', 'reserved', 'maintenance'].map((k) => [k, n(by[k])]),
    );
    const total = Object.values(c).reduce((a, b) => a + b, 0);
    const usable = total - c.maintenance;
    const rooms = await Room.findAll({
      where: { ...org, hostelId },
      attributes: ['id', 'roomTypeId'],
      ...t,
    });
    const types = rooms.length
      ? await RoomType.findAll({
          where: { ...org, id: [...new Set(rooms.map((r) => r.roomTypeId))] },
          attributes: ['id', 'name'],
          paranoid: false,
          ...t,
        })
      : [];
    const tName = new Map(types.map((x) => [x.id, x.name]));
    const rb = await Bed.findAll({
      where: { ...org, hostelId },
      attributes: ['roomId', 'status', [fn('count', col('id')), 'n']],
      group: ['room_id', 'status'],
      raw: true,
      ...t,
    });
    const byRoom = {};
    for (const r of rb) (byRoom[r.roomId] ||= {})[r.status] = n(r.n);
    const roomType = {};
    let emptyRooms = 0;
    let fullRooms = 0;
    for (const r of rooms) {
      const b = byRoom[r.id] || {};
      const tot = Object.values(b).reduce((a, x) => a + x, 0);
      const busy = (b.occupied || 0) + (b.reserved || 0);
      const nm = tName.get(r.roomTypeId) || 'Room';
      const e = (roomType[nm] ||= { name: nm, rooms: 0, beds: 0, occupied: 0 });
      e.rooms++;
      e.beds += tot;
      e.occupied += busy;
      if (tot && busy === 0) emptyRooms++;
      if (tot && busy === tot) fullRooms++;
    }
    out.beds = {
      ...c,
      total,
      occupancyPct: usable ? Math.round(((c.occupied + c.reserved) / usable) * 1000) / 10 : 0,
      rooms: rooms.length,
      emptyRooms,
      fullRooms,
      byRoomType: Object.values(roomType),
    };
  }

  if (can('dashboard.view_students')) {
    const base = { ...org, hostelId };
    const status = await countBy(Student, base, 'status', ctx);
    const gender = await countBy(Student, { ...base, status: 'active' }, 'gender', ctx);
    out.students = {
      active: n(status.active),
      total: Object.values(status).reduce((a, b) => a + n(b), 0),
      activeByGender: Object.entries(gender).map(([g, c]) => ({ gender: g, n: c })),
      newThisMonth: await Student.count({
        where: { ...base, created_at: { [Op.gte]: monthStart() } },
        ...t,
      }),
    };
  }

  if (can('dashboard.view_occupancy')) {
    const months = lastMonths(6);
    const since = months[0].from;
    const rows = await BedAllocation.findAll({
      where: {
        ...org,
        hostelId,
        [Op.or]: [{ checkInAt: { [Op.gte]: since } }, { checkOutAt: { [Op.gte]: since } }],
      },
      attributes: ['checkInAt', 'checkOutAt'],
      raw: true,
      ...t,
    });
    const within = (d, m) => d && new Date(d) >= m.from && new Date(d) < m.to;
    out.movement = months.map((m) => ({
      label: m.label,
      check_ins: rows.filter((r) => within(r.checkInAt, m)).length,
      check_outs: rows.filter((r) => within(r.checkOutAt, m)).length,
    }));
    const up = await BedAllocation.findAll({
      where: { ...org, hostelId, status: 'reserved' },
      order: [['startDate', 'ASC']],
      limit: 5,
      include: [
        { model: Student, as: 'student', attributes: ['fullName'], paranoid: false },
        { model: Room, as: 'room', attributes: ['roomNo'], paranoid: false },
      ],
      ...t,
    });
    out.upcoming = up.map((a) => ({
      id: a.id,
      full_name: a.student?.fullName,
      start_date: a.startDate,
      room_no: a.room?.roomNo,
    }));
  }

  if (can('dashboard.view_finance')) {
    const fin = {};
    {
      const months = lastMonths(6);
      const pays = await FeePayment.findAll({
        where: { ...org, hostelId, created_at: { [Op.gte]: months[0].from } },
        attributes: ['kind', 'amount', 'created_at'],
        raw: true,
        ...t,
      });
      const inM = (r, m) => new Date(r.created_at) >= m.from && new Date(r.created_at) < m.to;
      const net = (m) =>
        pays
          .filter((r) => inM(r, m))
          .reduce(
            (a, r) => (r.kind === 'payment' ? a.plus(r.amount) : a.minus(r.amount)),
            new Decimal(0),
          );
      fin.collectedSeries = months.map((m) => ({ label: m.label, amount: net(m).toFixed(2) }));
      fin.collectedThisMonth = net(months[months.length - 1]).toFixed(2);
    }
    {
      const live = { ...org, hostelId, status: { [Op.in]: ['open', 'partial'] } };
      const rows = await FeeInvoice.findAll({
        where: live,
        attributes: ['total', 'paidAmount', 'dueDate'],
        raw: true,
        ...t,
      });
      const due = (r) => new Decimal(r.total).minus(r.paidAmount);
      fin.outstanding = rows.reduce((a, r) => a.plus(due(r)), new Decimal(0)).toFixed(2);
      const overdue = rows.filter((r) => String(r.dueDate) < today);
      fin.overdueCount = overdue.length;
      fin.overdueAmount = overdue.reduce((a, r) => a.plus(due(r)), new Decimal(0)).toFixed(2);
      fin.openInvoices = rows.length;
    }
    {
      fin.openFines = await Fine.count({ where: { ...org, hostelId, status: 'open' }, ...t });
    }
    out.finance = fin;
  }
  if (can('dashboard.view_finance')) {
    out.expenses = {
      approvedThisMonth: (
        await sum(
          Expense,
          {
            ...org,
            hostelId,
            status: 'approved',
            expenseDate: { [Op.gte]: ymd(monthStart()) },
          },
          'amount',
          t,
        )
      ).toFixed(2),
      pending: await Expense.count({ where: { ...org, hostelId, status: 'pending' }, ...t }),
    };
  }

  if (can('dashboard.view_attendance')) {
    const activeStudents = await Student.count({
      where: { ...org, hostelId, status: 'active' },
      ...t,
    });
    const since = addDays(today, -6);
    const rows = await AttendanceRecord.findAll({
      where: { ...org, hostelId, attendanceDate: { [Op.gte]: since } },
      attributes: ['attendanceDate', 'status'],
      raw: true,
      ...t,
    });
    const days = Array.from({ length: 7 }, (_, i) => addDays(since, i));
    const per = (d) => {
      const r = rows.filter((x) => x.attendanceDate === d);
      const c = (s) => r.filter((x) => x.status === s).length;
      const counted = r.length - c('leave');
      return {
        date: d,
        marked: r.length,
        present: c('present'),
        absent: c('absent'),
        late: c('late'),
        leave: c('leave'),
        pct: counted ? Math.round(((c('present') + c('late')) / counted) * 1000) / 10 : null,
      };
    };
    const series = days.map(per);
    out.attendance = {
      students: activeStudents,
      today: series[series.length - 1],
      series,
    };
  }

  if (can('dashboard.view_leave')) {
    out.leaves = {
      pending: await LeaveRequest.count({ where: { ...org, hostelId, status: 'pending' }, ...t }),
      onLeaveToday: await LeaveRequest.count({
        where: {
          ...org,
          hostelId,
          status: 'approved',
          fromDate: { [Op.lte]: today },
          toDate: { [Op.gte]: today },
        },
        ...t,
      }),
      upcoming: (
        await LeaveRequest.findAll({
          where: { ...org, hostelId, status: 'approved', toDate: { [Op.gte]: today } },
          order: [['from_date', 'ASC']],
          limit: 5,
          ...t,
        })
      ).map((l) => ({
        id: l.id,
        student_id: l.studentId,
        from_date: l.fromDate,
        to_date: l.toDate,
      })),
    };
    const ids = out.leaves.upcoming.map((u) => u.student_id);
    if (ids.length) {
      const ss = await Student.findAll({
        where: { ...org, id: ids },
        attributes: ['id', 'fullName'],
        paranoid: false,
        ...t,
      });
      const nm = new Map(ss.map((s) => [s.id, s.fullName]));
      out.leaves.upcoming.forEach((u) => (u.student_name = nm.get(u.student_id) || null));
    }
  }
  const allow = (k) => (can('dashboard.view_' + k) ? { hostelId } : null);
  Object.assign(out, await insights(ctx, allow, range), await opsInsights(ctx, allow));
  return out;
}
module.exports = { buildHostel };
