const { sel, one, scopeOf } = require('../../helpers/tenantSql');
const subscriptionService = require('../billing/subscription.service');
const Decimal = require('decimal.js');

// One call builds only the sections the caller may see; hostel-scoped roles only see their own hostels' numbers.
const gate = (perms, key) => perms.can(key, { anyScope: true });
const hostelFilter = (perms, key, col = 'hostel_id') => {
  const s = scopeOf(perms, key);
  return s === null ? { sql: '', r: {} } : { sql: ` AND ${col} = ANY(:hs::uuid[])`, r: { hs: s } };
};
const n = (v) => Number(v) || 0;

async function build(ctx, perms) {
  const out = { generatedAt: new Date().toISOString() };

  if (gate(perms, 'bed.view')) {
    const f = hostelFilter(perms, 'bed.view');
    const by = await sel(ctx, `SELECT status, count(*)::int n FROM beds WHERE organization_id=:o AND deleted_at IS NULL${f.sql} GROUP BY status`, f.r);
    const c = Object.fromEntries(['available', 'occupied', 'reserved', 'maintenance'].map((k) => [k, n(by.find((x) => x.status === k)?.n)]));
    const total = Object.values(c).reduce((a, b) => a + b, 0);
    const usable = total - c.maintenance;
    const hf = hostelFilter(perms, 'bed.view', 'h.id');
    const hostels = await sel(ctx, `SELECT h.id, h.name, h.type,
        count(b.id)::int total, count(b.id) FILTER (WHERE b.status='occupied')::int occupied,
        count(b.id) FILTER (WHERE b.status='reserved')::int reserved, count(b.id) FILTER (WHERE b.status='maintenance')::int maintenance
      FROM hostels h LEFT JOIN beds b ON b.organization_id=h.organization_id AND b.hostel_id=h.id AND b.deleted_at IS NULL
      WHERE h.organization_id=:o AND h.deleted_at IS NULL${hf.sql} GROUP BY h.id ORDER BY h.name LIMIT 50`, hf.r);
    out.beds = { ...c, total, occupancyPct: usable ? Math.round(((c.occupied + c.reserved) / usable) * 1000) / 10 : 0, hostels };
  }

  if (gate(perms, 'student.view')) {
    const f = hostelFilter(perms, 'student.view');
    // Hostel-scoped roles only see students of their hostels (unassigned students are org-wide data).
    const base = `FROM students WHERE organization_id=:o AND deleted_at IS NULL${f.sql}`;
    const status = await sel(ctx, `SELECT status, count(*)::int n ${base} GROUP BY status`, f.r);
    const gender = await sel(ctx, `SELECT gender, count(*)::int n ${base} AND status='active' GROUP BY gender`, f.r);
    const nw = await one(ctx, `SELECT count(*)::int n ${base} AND created_at >= date_trunc('month', now())`, f.r);
    const unassigned = await one(ctx, `SELECT count(*)::int n FROM students s WHERE s.organization_id=:o AND s.deleted_at IS NULL AND s.status='active'${f.sql}
      AND NOT EXISTS (SELECT 1 FROM bed_allocations a WHERE a.organization_id=s.organization_id AND a.student_id=s.id AND a.status IN ('reserved','active'))`, f.r);
    out.students = { total: status.reduce((a, x) => a + x.n, 0), byStatus: status, activeByGender: gender, newThisMonth: nw.n, withoutBed: unassigned.n };
  }

  if (gate(perms, 'allocation.view')) {
    const f = hostelFilter(perms, 'allocation.view');
    out.movement = await sel(ctx, `SELECT to_char(m, 'Mon YY') label, to_char(m, 'YYYY-MM') ym,
        (SELECT count(*)::int FROM bed_allocations a WHERE a.organization_id=:o AND a.check_in_at >= m AND a.check_in_at < m + interval '1 month'${f.sql}) check_ins,
        (SELECT count(*)::int FROM bed_allocations a WHERE a.organization_id=:o AND a.check_out_at >= m AND a.check_out_at < m + interval '1 month'${f.sql}) check_outs
      FROM generate_series(date_trunc('month', now()) - interval '5 months', date_trunc('month', now()), interval '1 month') m ORDER BY m`, f.r);
    out.upcoming = await sel(ctx, `SELECT a.id, s.full_name, s.admission_no, a.start_date, h.name hostel_name, r.room_no
      FROM bed_allocations a JOIN students s ON s.organization_id=a.organization_id AND s.id=a.student_id
      JOIN hostels h ON h.organization_id=a.organization_id AND h.id=a.hostel_id JOIN rooms r ON r.organization_id=a.organization_id AND r.id=a.room_id
      WHERE a.organization_id=:o AND a.status='reserved'${f.sql.replace('hostel_id', 'a.hostel_id')} ORDER BY a.start_date LIMIT 5`, f.r);
  }

  if (gate(perms, 'student_admission.view')) {
    const f = perms.orgWide.has('student_admission.view') || perms.isOwner ? { sql: '', r: {} } : { sql: ' AND hostel_id = ANY(:hs::uuid[])', r: { hs: scopeOf(perms, 'student_admission.view') } };
    out.admissions = await sel(ctx, `SELECT status, count(*)::int n FROM student_admissions WHERE organization_id=:o AND deleted_at IS NULL${f.sql} GROUP BY status`, f.r);
  }

  if (gate(perms, 'student_document.view')) {
    out.pendingDocuments = (await one(ctx, "SELECT count(*)::int n FROM student_documents WHERE organization_id=:o AND deleted_at IS NULL AND status='pending'")).n;
  }

  if (gate(perms, 'deposit.view')) {
    const t = await one(ctx, `SELECT
        coalesce(sum(amount) FILTER (WHERE kind='collect'),0)::text collected, coalesce(sum(amount) FILTER (WHERE kind='refund'),0)::text refunded,
        coalesce(sum(amount) FILTER (WHERE kind='forfeit'),0)::text forfeited,
        coalesce(sum(amount) FILTER (WHERE kind='collect' AND created_at >= date_trunc('month', now())),0)::text collected_month
      FROM deposit_transactions WHERE organization_id=:o`);
    out.deposits = { held: new Decimal(t.collected).minus(t.refunded).minus(t.forfeited).toFixed(2), collectedThisMonth: new Decimal(t.collected_month).toFixed(2) };
  }

  if (gate(perms, 'subscription.view')) {
    try {
      const s = await subscriptionService.current(ctx);
      out.subscription = { status: s.status, plan: s.plan, currentPeriodEnd: s.currentPeriodEnd, trialEndsAt: s.trialEndsAt, usage: s.usage, openInvoices: (s.openInvoices || []).length };
    } catch { out.subscription = null; }
  }

  if (perms.isOwner || gate(perms, 'org_user.view')) {
    out.activity = await sel(ctx, `SELECT l.id, l.action, l.entity, l.created_at, u.name actor_name
      FROM audit_logs l LEFT JOIN users u ON u.id = l.actor_user_id WHERE l.organization_id=:o ORDER BY l.created_at DESC LIMIT 8`);
  }
  return out;
}
module.exports = { build };
