// Tenant dashboard. Sequelize models only. One call builds only the sections the caller may see;
// hostel-scoped roles only see their own hostels' numbers.
const { Op, fn, col } = require('sequelize');
const Decimal = require('decimal.js');
const {
  Bed,
  Hostel,
  Student,
  StudentAdmission,
  StudentDocument,
  BedAllocation,
  DepositTransaction,
  AuditLog,
  User,
  Room,
} = require('../../db/models');
const { scopeOf } = require('../../helpers/tenantSql');
const { inScope, countBy } = require('../../helpers/query');
const { lastMonths, monthStart } = require('../../helpers/months');
const subscriptionService = require('../billing/subscription.service');

const gate = (perms, key) => perms.can(key, { anyScope: true });
const n = (v) => Number(v) || 0;
/** Scope as a where fragment on `column`: {} for org-wide, { [column]: in(ids) } for hostel-scoped roles. */
const scoped = (perms, key, column = 'hostelId') => {
  const s = scopeOf(perms, key);
  return s === null ? {} : { [column]: inScope(s) };
};

async function build(ctx, perms) {
  const out = { generatedAt: new Date().toISOString() };
  const t = { transaction: ctx.transaction };
  const org = { organizationId: ctx.organizationId };

  if (gate(perms, 'bed.view')) {
    const by = await countBy(Bed, { ...org, ...scoped(perms, 'bed.view') }, 'status', ctx);
    const c = Object.fromEntries(
      ['available', 'occupied', 'reserved', 'maintenance'].map((k) => [k, n(by[k])]),
    );
    const total = Object.values(c).reduce((a, b) => a + b, 0);
    const usable = total - c.maintenance;
    const hs = await Hostel.findAll({
      where: { ...org, ...scoped(perms, 'bed.view', 'id') },
      attributes: ['id', 'name', 'type'],
      order: [['name', 'ASC']],
      limit: 50,
      ...t,
    });
    const rows = await Bed.findAll({
      where: { ...org, hostelId: hs.map((h) => h.id) },
      attributes: ['hostelId', 'status', [fn('count', col('id')), 'n']],
      group: ['hostel_id', 'status'],
      raw: true,
      ...t,
    });
    const per = {};
    for (const r of rows) (per[r.hostelId] ||= {})[r.status] = n(r.n);
    const hostels = hs.map((h) => {
      const b = per[h.id] || {};
      return {
        id: h.id,
        name: h.name,
        type: h.type,
        total: Object.values(b).reduce((a, x) => a + x, 0),
        occupied: b.occupied || 0,
        reserved: b.reserved || 0,
        maintenance: b.maintenance || 0,
      };
    });
    out.beds = {
      ...c,
      total,
      occupancyPct: usable ? Math.round(((c.occupied + c.reserved) / usable) * 1000) / 10 : 0,
      hostels,
    };
  }

  if (gate(perms, 'student.view')) {
    // Hostel-scoped roles only see students of their hostels (unassigned students are org-wide data).
    const base = { ...org, ...scoped(perms, 'student.view') };
    const status = Object.entries(await countBy(Student, base, 'status', ctx)).map(([s, c]) => ({
      status: s,
      n: c,
    }));
    const gender = Object.entries(
      await countBy(Student, { ...base, status: 'active' }, 'gender', ctx),
    ).map(([g, c]) => ({ gender: g, n: c }));
    const nw = await Student.count({
      where: { ...base, created_at: { [Op.gte]: monthStart() } },
      ...t,
    });
    const live = await BedAllocation.findAll({
      where: { ...org, status: ['reserved', 'active'] },
      attributes: ['studentId'],
      raw: true,
      ...t,
    });
    const withoutBed = await Student.count({
      where: {
        ...base,
        status: 'active',
        ...(live.length ? { id: { [Op.notIn]: live.map((x) => x.studentId) } } : {}),
      },
      ...t,
    });
    out.students = {
      total: status.reduce((a, x) => a + x.n, 0),
      byStatus: status,
      activeByGender: gender,
      newThisMonth: nw,
      withoutBed,
    };
  }

  if (gate(perms, 'allocation.view')) {
    const sc = scoped(perms, 'allocation.view');
    const months = lastMonths(6);
    const since = months[0].from;
    const rows = await BedAllocation.findAll({
      where: {
        ...org,
        ...sc,
        [Op.or]: [{ checkInAt: { [Op.gte]: since } }, { checkOutAt: { [Op.gte]: since } }],
      },
      attributes: ['checkInAt', 'checkOutAt'],
      raw: true,
      ...t,
    });
    const within = (d, m) => d && new Date(d) >= m.from && new Date(d) < m.to;
    out.movement = months.map((m) => ({
      label: m.label,
      ym: m.ym,
      check_ins: rows.filter((r) => within(r.checkInAt, m)).length,
      check_outs: rows.filter((r) => within(r.checkOutAt, m)).length,
    }));
    const up = await BedAllocation.findAll({
      where: { ...org, ...sc, status: 'reserved' },
      order: [['startDate', 'ASC']],
      limit: 5,
      ...t,
      include: [
        { model: Student, as: 'student', attributes: ['fullName', 'admissionNo'], paranoid: false },
        { model: Hostel, as: 'hostel', attributes: ['name'], paranoid: false },
        { model: Room, as: 'room', attributes: ['roomNo'], paranoid: false },
      ],
    });
    out.upcoming = up.map((a) => ({
      id: a.id,
      full_name: a.student?.fullName,
      admission_no: a.student?.admissionNo,
      start_date: a.startDate,
      hostel_name: a.hostel?.name,
      room_no: a.room?.roomNo,
    }));
  }

  if (gate(perms, 'student_admission.view')) {
    out.admissions = Object.entries(
      await countBy(
        StudentAdmission,
        { ...org, ...scoped(perms, 'student_admission.view') },
        'status',
        ctx,
      ),
    ).map(([s, c]) => ({ status: s, n: c }));
  }

  if (gate(perms, 'student_document.view')) {
    out.pendingDocuments = await StudentDocument.count({
      where: { ...org, status: 'pending' },
      ...t,
    });
  }

  if (gate(perms, 'deposit.view')) {
    const sums = async (extra = {}) => {
      const rows = await DepositTransaction.findAll({
        where: { ...org, ...extra },
        attributes: ['kind', [fn('sum', col('amount')), 's']],
        group: ['kind'],
        raw: true,
        ...t,
      });
      return Object.fromEntries(rows.map((r) => [r.kind, new Decimal(r.s || 0)]));
    };
    const all = await sums();
    const month = await sums({ created_at: { [Op.gte]: monthStart() } });
    const z = new Decimal(0);
    out.deposits = {
      held: (all.collect || z)
        .minus(all.refund || z)
        .minus(all.forfeit || z)
        .toFixed(2),
      collectedThisMonth: (month.collect || z).toFixed(2),
    };
  }

  if (gate(perms, 'subscription.view')) {
    try {
      const s = await subscriptionService.current(ctx);
      out.subscription = {
        status: s.status,
        plan: s.plan,
        currentPeriodEnd: s.currentPeriodEnd,
        trialEndsAt: s.trialEndsAt,
        usage: s.usage,
        openInvoices: (s.openInvoices || []).length,
      };
    } catch {
      out.subscription = null;
    }
  }

  if (perms.isOwner || gate(perms, 'org_user.view')) {
    const logs = await AuditLog.findAll({
      where: org,
      include: [{ model: User, as: 'actor', attributes: ['name'], required: false }],
      order: [['created_at', 'DESC']],
      limit: 8,
      ...t,
    });
    out.activity = logs.map((l) => ({
      id: l.id,
      action: l.action,
      entity: l.entity,
      created_at: l.created_at,
      actor_name: l.actor?.name ?? null,
    }));
  }
  return out;
}
module.exports = { build };
