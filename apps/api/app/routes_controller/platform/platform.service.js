// Super Admin realm services. Sequelize models only, on the platform connection (hms_platform, BYPASSRLS, SELECT on most tables).
// Aggregates only for tenant data: never student or finance rows of a tenant.
const crypto = require('crypto');
const { Op, fn, col } = require('sequelize');
const { P } = require('../../db/platform');
const { audit } = require('./platform.auth');
const { signAccess } = require('../../helpers/tokenService');
const { sha256 } = require('../auth/auth.service');
const { D } = require('../billing/money');
const { notFound, unprocessable } = require('../../../utils/lib/errors');

const SUPPORT_SESSION_MS = 2 * 3600 * 1000; // hard cap; cannot be refreshed
const DAY = 86400000;
const maskMobile = (m) => (m ? m.slice(0, -4).replace(/\d/g, '*') + m.slice(-4) : m);
const { monthStart, lastMonths } = require('../../helpers/months');
/** Counts rows per value of `column`: { value: n }. */
async function countBy(Model, where, column, extra = {}) {
  const rows = await Model.findAll({
    attributes: [column, [fn('count', col('*')), 'n']],
    where,
    group: [column],
    raw: true,
    ...extra,
  });
  return Object.fromEntries(rows.map((r) => [r[column], Number(r.n)]));
}
const sumAmount = async (where) =>
  D(
    (
      await P.SubscriptionPayment.findOne({
        attributes: [[fn('coalesce', fn('sum', col('amount')), 0), 's']],
        where,
        raw: true,
      })
    ).s,
  ).toFixed(2);

async function dashboard() {
  const now = new Date();
  const {
    Organization,
    Branch,
    User,
    OrganizationMember,
    OrganizationSubscription,
    SubscriptionPayment,
    ManualPaymentRequest,
    Hostel,
    Bed,
    Student,
    Plan,
  } = P;
  const orgs = {
    total: await Organization.count(),
    active: await Organization.count({ where: { status: 'active' } }),
    suspended: await Organization.count({ where: { status: 'suspended' } }),
    pending: await Organization.count({ where: { status: 'pending' } }),
    new_30d: await Organization.count({
      where: { created_at: { [Op.gt]: new Date(now - 30 * DAY) } },
    }),
  };
  const users = await User.count();
  const branches = await Branch.count();
  const recentRows = await Organization.findAll({ order: [['created_at', 'DESC']], limit: 5 });
  const memberCounts = await countBy(
    OrganizationMember,
    { organizationId: recentRows.map((o) => o.id), status: 'active' },
    'organization_id',
  );
  const recent = recentRows.map((o) => ({
    id: o.id,
    name: o.name,
    status: o.status,
    created_at: o.created_at,
    members: memberCounts[o.id] || 0,
  }));

  const allSubs = await OrganizationSubscription.findAll({
    attributes: ['status', 'trialEndsAt', 'currentPeriodEnd'],
    raw: true,
  });
  const subs = {
    total: allSubs.length,
    trialing: allSubs.filter((s) => s.status === 'trialing' && new Date(s.trialEndsAt) > now)
      .length,
    active: allSubs.filter((s) => s.status === 'active' && new Date(s.currentPeriodEnd) > now)
      .length,
    lapsed: allSubs.filter(
      (s) =>
        ['expired', 'cancelled'].includes(s.status) ||
        (s.status === 'trialing' && new Date(s.trialEndsAt) <= now),
    ).length,
    past_due: allSubs.filter((s) => s.status === 'past_due').length,
  };
  const paid = { status: 'succeeded' };
  const rev = {
    total: await sumAmount(paid),
    this_month: await sumAmount({ ...paid, paidAt: { [Op.gt]: monthStart(now) } }),
  };
  const pendingManual = await ManualPaymentRequest.count({ where: { status: 'pending' } });
  const transactions = (
    await SubscriptionPayment.findAll({
      where: paid,
      include: [{ model: Organization, as: 'organization', attributes: ['name'], paranoid: false }],
      order: [['paidAt', 'DESC']],
      limit: 5,
    })
  ).map((p) => ({
    id: p.id,
    organization_name: p.organization?.name,
    method: p.method,
    amount: p.amount,
    paid_at: p.paidAt,
  }));

  // ---- Insights ----
  const months = lastMonths(6, now);
  const since = months[0].from;
  const signupRows = await Organization.findAll({
    attributes: ['created_at'],
    where: { created_at: { [Op.gte]: since } },
    raw: true,
  });
  const signups = months.map((m) => ({
    label: m.label,
    n: signupRows.filter((o) => new Date(o.created_at) >= m.from && new Date(o.created_at) < m.to)
      .length,
  }));
  const payRows = await SubscriptionPayment.findAll({
    attributes: ['amount', 'paidAt'],
    where: { ...paid, paidAt: { [Op.gte]: since } },
    raw: true,
  });
  const revenueTrend = months.map((m) => ({
    label: m.label,
    amount: payRows
      .filter((p) => new Date(p.paidAt) >= m.from && new Date(p.paidAt) < m.to)
      .reduce((a, p) => a.plus(D(p.amount)), D(0))
      .toString(),
  }));

  const liveSubs = await OrganizationSubscription.findAll({
    where: { status: ['trialing', 'active', 'past_due'] },
    include: [
      { model: Plan, as: 'plan', attributes: ['name', 'code'] },
      { model: Organization, as: 'organization', required: true, attributes: ['id', 'name'] },
    ],
  });
  const mix = new Map();
  for (const s of liveSubs) {
    const k = s.plan.code;
    mix.set(k, { name: s.plan.name, code: k, n: (mix.get(k)?.n || 0) + 1 });
  }
  const planMix = [...mix.values()].sort((a, b) => b.n - a.n);

  const bedCounts = await countBy(Bed, {}, 'status');
  const infra = {
    hostels: await Hostel.count(),
    beds: Object.values(bedCounts).reduce((a, b) => a + b, 0),
    occupied: bedCounts.occupied || 0,
    reserved: bedCounts.reserved || 0,
    available: bedCounts.available || 0,
    maintenance: bedCounts.maintenance || 0,
    students: await Student.count({ where: { status: 'active' } }),
  };
  const endsAt = (s) => (s.status === 'trialing' ? s.trialEndsAt : s.currentPeriodEnd);
  const dueSoon = liveSubs
    .filter(
      (s) =>
        ['trialing', 'active'].includes(s.status) &&
        endsAt(s) &&
        new Date(endsAt(s)) >= now &&
        new Date(endsAt(s)) <= new Date(now.getTime() + 14 * DAY),
    )
    .sort((a, b) => new Date(endsAt(a)) - new Date(endsAt(b)))
    .slice(0, 6)
    .map((s) => ({
      id: s.organization.id,
      name: s.organization.name,
      status: s.status,
      plan: s.plan.name,
      ends_at: endsAt(s),
    }));
  const pastDue = liveSubs
    .filter((s) => s.status === 'past_due')
    .sort((a, b) => new Date(a.graceEndsAt) - new Date(b.graceEndsAt))
    .slice(0, 6)
    .map((s) => ({
      id: s.organization.id,
      name: s.organization.name,
      plan: s.plan.name,
      grace_ends_at: s.graceEndsAt,
    }));

  const allOrgs = await Organization.findAll({ attributes: ['id', 'name', 'status'], raw: true });
  const hostelRows = await Hostel.findAll({ attributes: ['id', 'organizationId'], raw: true });
  const bedRows = await Bed.findAll({
    attributes: ['organizationId', 'status', [fn('count', col('id')), 'n']],
    group: ['organization_id', 'status'],
    raw: true,
  });
  const hostelsBy = {};
  for (const h of hostelRows) hostelsBy[h.organizationId] = (hostelsBy[h.organizationId] || 0) + 1;
  const bedsBy = {};
  const usedBy = {};
  for (const b of bedRows) {
    bedsBy[b.organizationId] = (bedsBy[b.organizationId] || 0) + Number(b.n);
    if (['occupied', 'reserved'].includes(b.status))
      usedBy[b.organizationId] = (usedBy[b.organizationId] || 0) + Number(b.n);
  }
  const topOrgs = allOrgs
    .map((o) => ({
      id: o.id,
      name: o.name,
      hostels: hostelsBy[o.id] || 0,
      beds: bedsBy[o.id] || 0,
      used: usedBy[o.id] || 0,
    }))
    .sort((a, b) => b.beds - a.beds || a.name.localeCompare(b.name))
    .slice(0, 5);
  const dormant = allOrgs.filter((o) => o.status === 'active' && !hostelsBy[o.id]).length;
  return {
    signups,
    revenueTrend,
    planMix,
    infra,
    dueSoon,
    pastDue,
    topOrgs,
    orgsWithoutHostel: dormant,
    organizations: orgs,
    users,
    branches,
    recentOrganizations: recent,
    subscriptions: subs,
    revenue: rev,
    pendingManualPayments: pendingManual,
    recentTransactions: transactions,
  };
}

async function listOrganizations({ q: search, status, page = 1, limit = 20 }) {
  const lim = Math.min(Math.max(Number(limit) || 20, 1), 100);
  const pg = Math.max(Number(page) || 1, 1);
  const where = {};
  if (search) {
    const like = `%${search}%`;
    where[Op.or] = [{ name: { [Op.iLike]: like } }, { slug: { [Op.iLike]: like } }];
  }
  if (['pending', 'active', 'suspended', 'closed'].includes(status)) where.status = status;
  const { rows, count } = await P.Organization.findAndCountAll({
    where,
    order: [['created_at', 'DESC']],
    limit: lim,
    offset: (pg - 1) * lim,
  });
  const ids = rows.map((o) => o.id);
  const members = await countBy(
    P.OrganizationMember,
    { organizationId: ids, status: 'active' },
    'organization_id',
  );
  const branches = await countBy(P.Branch, { organizationId: ids }, 'organization_id');
  return {
    rows: rows.map((o) => ({
      id: o.id,
      name: o.name,
      slug: o.slug,
      status: o.status,
      city: o.city,
      created_at: o.created_at,
      members: members[o.id] || 0,
      branches: branches[o.id] || 0,
    })),
    meta: { page: pg, limit: lim, total: count },
  };
}

/** Aggregates only: no student/finance/PII. Reading a tenant's detail is itself audited by the route. */
async function organizationDetail(id) {
  const o = await P.Organization.findByPk(id);
  if (!o) throw notFound('Organization not found');
  const owner = o.ownerUserId
    ? await P.User.findByPk(o.ownerUserId, { attributes: ['name', 'mobile'] })
    : null;
  const counts = {
    members: await P.OrganizationMember.count({ where: { organizationId: id, status: 'active' } }),
    branches: await P.Branch.count({ where: { organizationId: id } }),
    roles: await P.Role.count({ where: { organizationId: id, isActive: true } }),
  };
  return {
    id: o.id,
    name: o.name,
    slug: o.slug,
    status: o.status,
    email: o.email,
    phone: o.phone,
    address: o.address,
    pincode: o.pincode,
    city: o.city,
    state: o.state,
    timezone: o.timezone,
    currency: o.currency,
    created_at: o.created_at,
    owner_name: owner?.name ?? null,
    ownerMobile: maskMobile(owner?.mobile ?? null),
    counts,
  };
}

async function setOrganizationStatus(adminCtx, id, status, reason) {
  const o = await P.Organization.findByPk(id, { attributes: ['id', 'status'] });
  if (!o) throw notFound('Organization not found');
  if (o.status === status) throw unprocessable(`Organization is already ${status}`);
  if (status === 'active' && !['suspended', 'pending'].includes(o.status))
    throw unprocessable('Only suspended or pending organizations can be activated');
  await P.Organization.update({ status }, { where: { id }, silent: true }); // platform holds a column-level grant on status only
  await audit({
    ...adminCtx,
    action: status === 'suspended' ? 'organization.suspend' : 'organization.activate',
    targetType: 'organization',
    targetId: id,
    organizationId: id,
    detail: { from: o.status, to: status, reason },
  });
  return { id, status };
}

async function listAudit({ organizationId, page = 1, limit = 50 }) {
  const lim = Math.min(Math.max(Number(limit) || 50, 1), 200);
  const rows = await P.PlatformAuditLog.findAll({
    where: organizationId ? { organizationId } : {},
    include: [{ model: P.PlatformAdmin, as: 'admin', attributes: ['name'], required: false }],
    order: [['created_at', 'DESC']],
    limit: lim,
    offset: (Math.max(Number(page) || 1, 1) - 1) * lim,
  });
  return rows.map((l) => ({
    id: l.id,
    action: l.action,
    target_type: l.targetType,
    target_id: l.targetId,
    organization_id: l.organizationId,
    detail: l.detail,
    ip: l.ip,
    created_at: l.created_at,
    admin_name: l.admin?.name ?? null,
  }));
}

/** Every hostel in the ERP, across all organizations. Bed counts only: no student or finance data. */
async function listHostels({ q: search, organizationId, type, status, page = 1, limit = 20 }) {
  const lim = Math.min(Math.max(Number(limit) || 20, 1), 100);
  const pg = Math.max(Number(page) || 1, 1);
  const where = {};
  if (/^[0-9a-f-]{36}$/i.test(organizationId || '')) where.organizationId = organizationId;
  if (['boys', 'girls', 'coed'].includes(type)) where.type = type;
  if (['active', 'inactive'].includes(status)) where.status = status;
  if (search) {
    const like = `%${String(search).replace(/[%_\\]/g, (c) => `\\${c}`)}%`;
    where[Op.or] = [
      { name: { [Op.iLike]: like } },
      { code: { [Op.iLike]: like } },
      { '$organization.name$': { [Op.iLike]: like } },
    ];
  }
  const include = [
    {
      model: P.Organization,
      as: 'organization',
      required: true,
      attributes: ['id', 'name', 'status'],
    },
    { model: P.Branch, as: 'branch', attributes: ['name'], required: false },
  ];
  const { rows, count } = await P.Hostel.findAndCountAll({
    where,
    include,
    order: [
      [{ model: P.Organization, as: 'organization' }, 'name', 'ASC'],
      ['name', 'ASC'],
    ],
    limit: lim,
    offset: (pg - 1) * lim,
  });
  const beds = await P.Bed.findAll({
    attributes: ['hostelId', 'status', [fn('count', col('id')), 'n']],
    where: { hostelId: rows.map((h) => h.id) },
    group: ['hostel_id', 'status'],
    raw: true,
  });
  const by = {};
  for (const b of beds) (by[b.hostelId] ||= {})[b.status] = Number(b.n);
  const all = await P.Hostel.findAll({
    attributes: ['organizationId'],
    where,
    include: [{ model: P.Organization, as: 'organization', required: true, attributes: [] }],
    raw: true,
  });
  const totalBeds = await P.Bed.count({
    include: [{ model: P.Hostel, as: 'hostel', required: true, attributes: [] }],
  });
  return {
    rows: rows.map((h) => {
      const b = by[h.id] || {};
      return {
        id: h.id,
        name: h.name,
        code: h.code,
        type: h.type,
        status: h.status,
        created_at: h.created_at,
        organization_id: h.organization.id,
        organization_name: h.organization.name,
        organization_status: h.organization.status,
        branch_name: h.branch?.name ?? null,
        branch_id: h.branchId,
        address: h.address,
        phone: h.phone,
        email: h.email,
        total_beds: Object.values(b).reduce((x, y) => x + y, 0),
        occupied: b.occupied || 0,
        reserved: b.reserved || 0,
        available: b.available || 0,
        maintenance: b.maintenance || 0,
      };
    }),
    meta: { page: pg, limit: lim, total: count },
    summary: {
      hostels: count,
      organizations: new Set(all.map((x) => x.organizationId)).size,
      beds: totalBeds,
    },
  };
}

/**
 * Super Admin opens an organization as its owner ("support session"). Time-boxed (2h, not refreshable), needs a reason,
 * is recorded in the platform audit log, and every change made inside is stamped with the admin in the tenant audit log.
 */
async function enterOrganization({ adminId, ip, requestId }, orgId, reason, userId) {
  const o = await P.Organization.findByPk(orgId, { attributes: ['id', 'name', 'status'] });
  if (!o) throw notFound('Organization not found');
  if (o.status !== 'active') throw unprocessable('Only an active organization can be entered');
  // Log in as the chosen member, or (default) as the organization's owner.
  const owner = await P.OrganizationMember.findOne({
    where: {
      organizationId: orgId,
      status: 'active',
      ...(userId ? { userId } : { memberType: 'owner' }),
    },
    order: [['created_at', 'ASC']],
    include: [
      {
        model: P.User,
        required: true,
        where: { status: 'active' },
        attributes: ['id', 'authzVersion'],
      },
    ],
  });
  if (!owner)
    throw unprocessable(
      userId
        ? 'That user is not an active member of this organization'
        : 'This organization has no active owner account',
    );
  const sid = crypto.randomUUID();
  const exp = new Date(Date.now() + SUPPORT_SESSION_MS);
  await P.UserSession.create({
    id: sid,
    userId: owner.userId,
    organizationId: o.id,
    refreshHash: sha256(crypto.randomBytes(32).toString('hex')),
    refreshExpiresAt: exp,
    deviceName: 'Support session',
    platform: 'platform',
    ip: ip || null,
    impersonatedBy: adminId,
  });
  await audit({
    adminId,
    action: 'organization.enter',
    targetType: 'organization',
    targetId: o.id,
    organizationId: o.id,
    detail: {
      reason: reason || 'System admin login',
      asUserId: owner.userId,
      sessionId: sid,
      expiresAt: exp,
    },
    ip,
    requestId,
  });
  return {
    organization: { id: o.id, name: o.name },
    expiresAt: exp,
    accessToken: signAccess({
      userId: owner.userId,
      organizationId: o.id,
      sessionId: sid,
      authzVersion: owner.User.authzVersion,
      expiresIn: '2h',
    }),
    refreshToken: 'support-session', // deliberately unusable: the session ends at expiry
  };
}
/** Everyone who can be logged in as inside an organization (System Admin "Login as"). */
async function listMembers(orgId) {
  const o = await P.Organization.findByPk(orgId, { attributes: ['id'] });
  if (!o) throw notFound('Organization not found');
  const ms = await P.OrganizationMember.findAll({
    where: { organizationId: orgId, status: 'active' },
    include: [
      { model: P.User, required: true, attributes: ['id', 'name', 'mobile', 'username', 'status'] },
    ],
    order: [['created_at', 'ASC']],
  });
  const roles = await P.UserRole.findAll({
    where: { organizationId: orgId, revokedAt: null },
    include: [{ model: P.Role, as: 'role', attributes: ['name'] }],
  });
  const byMember = new Map();
  for (const r of roles)
    byMember.set(
      r.membershipId,
      [...(byMember.get(r.membershipId) || []), r.role?.name].filter(Boolean),
    );
  return ms.map((m) => ({
    user_id: m.userId,
    name: m.User.name,
    mobile: maskMobile(m.User.mobile),
    username: m.User.username,
    member_type: m.memberType,
    user_status: m.User.status,
    roles: [...new Set(byMember.get(m.id) || [])],
  }));
}

module.exports = {
  enterOrganization,
  listMembers,
  dashboard,
  listHostels,
  listOrganizations,
  organizationDetail,
  setOrganizationStatus,
  listAudit,
};
