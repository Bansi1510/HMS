const { platformDb } = require('../../db/platform');
const { q, audit } = require('./platform.auth');
const crypto = require('crypto');
const { signAccess } = require('../../helpers/tokenService');
const { sha256 } = require('../auth/auth.service');
const { notFound, unprocessable } = require('../../../utils/lib/errors');

const SUPPORT_SESSION_MS = 2 * 3600 * 1000; // hard cap; cannot be refreshed

const maskMobile = (m) => (m ? m.slice(0, -4).replace(/\d/g, '*') + m.slice(-4) : m);

async function dashboard() {
  const [orgs] = await q(`SELECT count(*)::int total, count(*) FILTER (WHERE status='active')::int active, count(*) FILTER (WHERE status='suspended')::int suspended,
    count(*) FILTER (WHERE status='pending')::int pending, count(*) FILTER (WHERE created_at > now() - interval '30 days')::int new_30d FROM organizations WHERE deleted_at IS NULL`);
  const [u] = await q('SELECT count(*)::int total FROM users WHERE deleted_at IS NULL');
  const [b] = await q('SELECT count(*)::int total FROM branches WHERE deleted_at IS NULL');
  const recent = await q(`SELECT o.id, o.name, o.status, o.created_at, (SELECT count(*)::int FROM organization_members m WHERE m.organization_id = o.id AND m.status='active') AS members
    FROM organizations o WHERE o.deleted_at IS NULL ORDER BY o.created_at DESC LIMIT 5`);
  const [subs] = await q(`SELECT count(*)::int total, count(*) FILTER (WHERE status='trialing' AND trial_ends_at > now())::int trialing, count(*) FILTER (WHERE status='active' AND current_period_end > now())::int active,
    count(*) FILTER (WHERE status IN ('expired','cancelled') OR (status='trialing' AND trial_ends_at <= now()))::int lapsed, count(*) FILTER (WHERE status='past_due')::int past_due FROM organization_subscriptions`);
  const [rev] = await q(`SELECT COALESCE(sum(amount),0)::numeric(14,2) AS total, COALESCE(sum(amount) FILTER (WHERE paid_at > date_trunc('month', now())),0)::numeric(14,2) AS this_month FROM subscription_payments WHERE status='succeeded'`);
  const [pending] = await q("SELECT count(*)::int n FROM manual_payment_requests WHERE status='pending'");
  const transactions = await q(`SELECT sp.id, o.name AS organization_name, sp.method, sp.amount, sp.paid_at FROM subscription_payments sp JOIN organizations o ON o.id=sp.organization_id WHERE sp.status='succeeded' ORDER BY sp.paid_at DESC LIMIT 5`);
  // ---- Insights (aggregates only; never student or finance rows of a tenant) ----
  const months = "generate_series(date_trunc('month', now()) - interval '5 months', date_trunc('month', now()), interval '1 month') m";
  const signups = await q(`SELECT to_char(m,'Mon YY') label, (SELECT count(*)::int FROM organizations o WHERE o.deleted_at IS NULL AND o.created_at >= m AND o.created_at < m + interval '1 month') n FROM ${months} ORDER BY m`);
  const revenueTrend = await q(`SELECT to_char(m,'Mon YY') label, (SELECT COALESCE(sum(amount),0)::text FROM subscription_payments p WHERE p.status='succeeded' AND p.paid_at >= m AND p.paid_at < m + interval '1 month') amount FROM ${months} ORDER BY m`);
  const planMix = await q(`SELECT p.name, p.code, count(*)::int n FROM organization_subscriptions s JOIN plans p ON p.id = s.plan_id
    JOIN organizations o ON o.id = s.organization_id AND o.deleted_at IS NULL WHERE s.status IN ('trialing','active','past_due') GROUP BY p.id ORDER BY n DESC`);
  const [infra] = await q(`SELECT (SELECT count(*)::int FROM hostels WHERE deleted_at IS NULL) hostels,
      count(*)::int beds, count(*) FILTER (WHERE status='occupied')::int occupied, count(*) FILTER (WHERE status='reserved')::int reserved,
      count(*) FILTER (WHERE status='available')::int available, count(*) FILTER (WHERE status='maintenance')::int maintenance,
      (SELECT count(*)::int FROM students WHERE deleted_at IS NULL AND status='active') students FROM beds WHERE deleted_at IS NULL`);
  const dueSoon = await q(`SELECT o.id, o.name, s.status, p.name plan, COALESCE(CASE WHEN s.status='trialing' THEN s.trial_ends_at END, s.current_period_end) ends_at
    FROM organization_subscriptions s JOIN organizations o ON o.id=s.organization_id AND o.deleted_at IS NULL JOIN plans p ON p.id=s.plan_id
    WHERE s.status IN ('trialing','active') AND COALESCE(CASE WHEN s.status='trialing' THEN s.trial_ends_at END, s.current_period_end) BETWEEN now() AND now() + interval '14 days'
    ORDER BY ends_at LIMIT 6`);
  const pastDue = await q(`SELECT o.id, o.name, p.name plan, s.grace_ends_at FROM organization_subscriptions s JOIN organizations o ON o.id=s.organization_id AND o.deleted_at IS NULL JOIN plans p ON p.id=s.plan_id WHERE s.status='past_due' ORDER BY s.grace_ends_at LIMIT 6`);
  const topOrgs = await q(`SELECT o.id, o.name, count(DISTINCT h.id)::int hostels, count(b.id)::int beds, count(b.id) FILTER (WHERE b.status IN ('occupied','reserved'))::int used
    FROM organizations o LEFT JOIN hostels h ON h.organization_id=o.id AND h.deleted_at IS NULL LEFT JOIN beds b ON b.organization_id=o.id AND b.hostel_id=h.id AND b.deleted_at IS NULL
    WHERE o.deleted_at IS NULL GROUP BY o.id ORDER BY beds DESC, o.name LIMIT 5`);
  const [dormant] = await q(`SELECT count(*)::int n FROM organizations o WHERE o.deleted_at IS NULL AND o.status='active' AND NOT EXISTS (SELECT 1 FROM hostels h WHERE h.organization_id=o.id AND h.deleted_at IS NULL)`);
  return { signups, revenueTrend, planMix, infra, dueSoon, pastDue, topOrgs, orgsWithoutHostel: dormant.n, organizations: orgs, users: u.total, branches: b.total, recentOrganizations: recent, subscriptions: subs, revenue: rev, pendingManualPayments: pending.n, recentTransactions: transactions };
}

async function listOrganizations({ q: search, status, page = 1, limit = 20 }) {
  const lim = Math.min(Math.max(Number(limit) || 20, 1), 100); const pg = Math.max(Number(page) || 1, 1);
  const like = search ? `%${search}%` : null; const st = ['pending', 'active', 'suspended', 'closed'].includes(status) ? status : null;
  const where = "o.deleted_at IS NULL AND (:like::text IS NULL OR o.name ILIKE :like OR o.slug ILIKE :like) AND (:st::text IS NULL OR o.status = :st)";
  const rows = await q(`SELECT o.id, o.name, o.slug, o.status, o.city, o.created_at,
      (SELECT count(*)::int FROM organization_members m WHERE m.organization_id=o.id AND m.status='active') AS members,
      (SELECT count(*)::int FROM branches b WHERE b.organization_id=o.id AND b.deleted_at IS NULL) AS branches
    FROM organizations o WHERE ${where} ORDER BY o.created_at DESC LIMIT :lim OFFSET :off`, { like, st, lim, off: (pg - 1) * lim });
  const [{ count }] = await q(`SELECT count(*)::int count FROM organizations o WHERE ${where}`, { like, st });
  return { rows, meta: { page: pg, limit: lim, total: count } };
}

/** Aggregates only: no student/finance/PII. Reading a tenant's detail is itself audited by the route. */
async function organizationDetail(id) {
  const [o] = await q(`SELECT o.id, o.name, o.slug, o.status, o.email, o.phone, o.city, o.state, o.timezone, o.currency, o.created_at,
      u.name AS owner_name, u.mobile AS owner_mobile FROM organizations o LEFT JOIN users u ON u.id = o.owner_user_id WHERE o.id=:id AND o.deleted_at IS NULL`, { id });
  if (!o) throw notFound('Organization not found');
  const [c] = await q(`SELECT (SELECT count(*)::int FROM organization_members WHERE organization_id=:id AND status='active') members,
      (SELECT count(*)::int FROM branches WHERE organization_id=:id AND deleted_at IS NULL) branches,
      (SELECT count(*)::int FROM roles WHERE organization_id=:id AND is_active) roles`, { id });
  const { owner_mobile, ...rest } = o;
  return { ...rest, ownerMobile: maskMobile(owner_mobile), counts: c };
}

async function setOrganizationStatus(adminCtx, id, status, reason) {
  const [o] = await q('SELECT id, status FROM organizations WHERE id=:id AND deleted_at IS NULL', { id });
  if (!o) throw notFound('Organization not found');
  if (o.status === status) throw unprocessable(`Organization is already ${status}`);
  if (status === 'active' && !['suspended', 'pending'].includes(o.status)) throw unprocessable('Only suspended or pending organizations can be activated');
  await platformDb.query('UPDATE organizations SET status=:status WHERE id=:id', { replacements: { status, id } });
  await audit({ ...adminCtx, action: status === 'suspended' ? 'organization.suspend' : 'organization.activate', targetType: 'organization', targetId: id, organizationId: id, detail: { from: o.status, to: status, reason } });
  return { id, status };
}

const listAudit = ({ organizationId, page = 1, limit = 50 }) => {
  const lim = Math.min(Math.max(Number(limit) || 50, 1), 200);
  return q(`SELECT l.id, l.action, l.target_type, l.target_id, l.organization_id, l.detail, l.ip, l.created_at, a.name AS admin_name
    FROM platform_audit_logs l LEFT JOIN platform_admins a ON a.id = l.admin_id WHERE (:org::uuid IS NULL OR l.organization_id = :org)
    ORDER BY l.created_at DESC LIMIT :lim OFFSET :off`, { org: organizationId || null, lim, off: (Math.max(Number(page) || 1, 1) - 1) * lim });
};
/** Every hostel in the ERP, across all organizations. Bed counts only: no student or finance data. */
async function listHostels({ q: search, organizationId, type, status, page = 1, limit = 20 }) {
  const lim = Math.min(Math.max(Number(limit) || 20, 1), 100); const pg = Math.max(Number(page) || 1, 1);
  const r = {
    like: search ? `%${String(search).replace(/[%_\\]/g, '\\module.exports = { dashboard, listOrganizations,')}%` : null,
    org: /^[0-9a-f-]{36}$/i.test(organizationId || '') ? organizationId : null,
    type: ['boys', 'girls', 'coed'].includes(type) ? type : null, st: ['active', 'inactive'].includes(status) ? status : null, lim, off: (pg - 1) * lim,
  };
  const where = `h.deleted_at IS NULL AND (:like::text IS NULL OR h.name ILIKE :like OR h.code ILIKE :like OR o.name ILIKE :like)
    AND (:org::uuid IS NULL OR h.organization_id = :org) AND (:type::text IS NULL OR h.type = :type) AND (:st::text IS NULL OR h.status = :st)`;
  const rows = await q(`SELECT h.id, h.name, h.code, h.type, h.status, h.created_at, o.id organization_id, o.name organization_name, o.status organization_status, br.name branch_name,
      count(b.id)::int total_beds, count(b.id) FILTER (WHERE b.status='occupied')::int occupied, count(b.id) FILTER (WHERE b.status='reserved')::int reserved,
      count(b.id) FILTER (WHERE b.status='available')::int available, count(b.id) FILTER (WHERE b.status='maintenance')::int maintenance
    FROM hostels h JOIN organizations o ON o.id = h.organization_id LEFT JOIN branches br ON br.organization_id = h.organization_id AND br.id = h.branch_id
    LEFT JOIN beds b ON b.organization_id = h.organization_id AND b.hostel_id = h.id AND b.deleted_at IS NULL
    WHERE ${where} GROUP BY h.id, o.id, br.name ORDER BY o.name, h.name LIMIT :lim OFFSET :off`, r);
  const [t] = await q(`SELECT count(*)::int hostels, count(DISTINCT h.organization_id)::int organizations,
      (SELECT count(*)::int FROM beds b JOIN hostels h2 ON h2.organization_id=b.organization_id AND h2.id=b.hostel_id AND h2.deleted_at IS NULL WHERE b.deleted_at IS NULL) beds
    FROM hostels h JOIN organizations o ON o.id = h.organization_id WHERE ${where}`, r);
  return { rows, meta: { page: pg, limit: lim, total: t.hostels }, summary: { hostels: t.hostels, organizations: t.organizations, beds: t.beds } };
}
/**
 * Super Admin opens an organization as its owner ("support session"). Time-boxed (2h, not refreshable), needs a reason,
 * is recorded in the platform audit log, and every change made inside is stamped with the admin in the tenant audit log.
 */
async function enterOrganization({ adminId, ip, requestId }, orgId, reason) {
  const [o] = await q(`SELECT o.id, o.name, o.status, ow.user_id owner_user_id, ow.authz_version, ow.user_status
    FROM organizations o LEFT JOIN LATERAL (
      SELECT m.user_id, u.authz_version, u.status user_status FROM organization_members m JOIN users u ON u.id = m.user_id AND u.deleted_at IS NULL
      WHERE m.organization_id = o.id AND m.member_type = 'owner' AND m.status = 'active' AND u.status = 'active' ORDER BY m.created_at LIMIT 1) ow ON true
    WHERE o.id=:id AND o.deleted_at IS NULL`, { id: orgId });
  if (!o) throw notFound('Organization not found');
  if (o.status !== 'active') throw unprocessable('Only an active organization can be entered');
  if (!o.owner_user_id) throw unprocessable('This organization has no active owner account');
  const sid = crypto.randomUUID();
  const exp = new Date(Date.now() + SUPPORT_SESSION_MS);
  await platformDb.query(
    `INSERT INTO user_sessions (id, user_id, organization_id, refresh_hash, refresh_expires_at, device_name, platform, ip, impersonated_by)
     VALUES (:sid,:uid,:oid,:hash,:exp,'Support session','platform',:ip,:aid)`,
    { replacements: { sid, uid: o.owner_user_id, oid: o.id, hash: sha256(crypto.randomBytes(32).toString('hex')), exp, ip: ip || null, aid: adminId } });
  await audit({ adminId, action: 'organization.enter', targetType: 'organization', targetId: o.id, organizationId: o.id, detail: { reason, sessionId: sid, expiresAt: exp }, ip, requestId });
  return {
    organization: { id: o.id, name: o.name }, expiresAt: exp,
    accessToken: signAccess({ userId: o.owner_user_id, organizationId: o.id, sessionId: sid, authzVersion: o.authz_version, expiresIn: '2h' }),
    refreshToken: 'support-session', // deliberately unusable: the session ends at expiry
  };
}
module.exports = { enterOrganization, dashboard, listHostels, listOrganizations, organizationDetail, setOrganizationStatus, listAudit };
