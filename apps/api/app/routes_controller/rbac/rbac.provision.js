// Default system roles created for every new organization. Templates are predicates over permission keys,
// evaluated against ENFORCED catalogue rights, so adding modules in later phases is picked up by syncSystemRoles().
const { Role, RolePermission, PermissionRight, PermissionModule } = require('../../db/models');
const { isRegistered, isReserved } = require('@hms/shared');

const mod = (k) => k.slice(0, k.lastIndexOf('.'));
const act = (k) => k.slice(k.lastIndexOf('.') + 1);
const inMods = (mods) => (k) => mods.includes(mod(k));
const NOT_DELETE = (k) => act(k) !== 'delete';
const ADMIN_EXCLUDE = ['subscription', 'subscription_payment'];
const INFRA = ['hostel', 'building', 'floor', 'room_type', 'room', 'bed', 'facility'];
const STUDENT = ['student', 'student_admission', 'guardian', 'student_document'];
// dashboard.view_<insight> rights a template gets (dashboard.view itself is granted to every role by the sync)
const dash = (insights) => (k) => insights.map((i) => `dashboard.view_${i}`).includes(k);
// which existing right shows that a member already works with an insight's data (used once, to backfill custom roles)
const INSIGHT_SOURCE = {
  occupancy: ['bed.view', 'allocation.view'],
  students: ['student.view', 'student_admission.view'],
  attendance: ['attendance.view'],
  leave: ['leave.view'],
  finance: ['fee_invoice.view', 'fee_payment.view', 'expense.view', 'deposit.view'],
  mess: ['mess_subscription.view'],
  visitors: ['visitor.view'],
  staff: ['staff.view', 'salary.view'],
  maintenance: ['complaint.view', 'maintenance_request.view'],
  inventory: ['inventory_item.view', 'asset.view'],
  subscription: ['subscription.view'],
  activity: ['org_user.view'],
};

const TEMPLATES = [
  {
    code: 'organization_owner',
    name: 'Organization Owner',
    description: 'Full control of the organization (protected).',
    isProtected: true,
    grantsAll: true,
  },
  {
    code: 'organization_admin',
    name: 'Organization Admin',
    description: 'Everything except billing.',
    match: (k) => !ADMIN_EXCLUDE.includes(mod(k)),
  },
  {
    code: 'hostel_manager',
    name: 'Hostel Manager',
    description: 'Runs day-to-day hostel operations.',
    match: (k) =>
      NOT_DELETE(k) &&
      k !== 'dashboard.view_subscription' &&
      ![
        'permission_group',
        'permission_module',
        'permission_right',
        'role',
        'user_role',
        'subscription',
        'subscription_invoice',
        'subscription_payment',
        'org_setting',
        'organization',
        'salary',
      ].includes(mod(k)),
  },
  {
    code: 'warden',
    name: 'Warden',
    description: 'Student welfare, attendance and leave.',
    match: (k) =>
      (inMods([...INFRA, ...STUDENT, 'allocation'])(k) && act(k) === 'view') ||
      (inMods([
        'attendance',
        'leave',
        'visitor',
        'complaint',
        'security_incident',
        'mess_attendance',
        'mess_menu',
        'mess_subscription',
      ])(k) &&
        NOT_DELETE(k)) ||
      (inMods(['mess_plan', 'staff', 'shift', 'maintenance_request'])(k) && act(k) === 'view') ||
      (inMods(['maintenance_request'])(k) && ['add', 'edit'].includes(act(k))) ||
      (inMods(['staff_attendance', 'inventory_item'])(k) &&
        ['view', 'add', 'edit'].includes(act(k))) ||
      (inMods(['asset', 'vendor', 'purchase_order'])(k) && act(k) === 'view') ||
      dash([
        'occupancy',
        'students',
        'attendance',
        'leave',
        'mess',
        'visitors',
        'maintenance',
        'activity',
      ])(k) ||
      k === 'dashboard.view',
  },
  {
    code: 'accountant',
    name: 'Accountant',
    description: 'Fees, payments, expenses.',
    match: (k) =>
      (inMods([
        'fee_category',
        'fee_structure',
        'fee_invoice',
        'fee_payment',
        'fine',
        'expense',
        'ledger',
        'deposit',
        'report',
        'salary',
      ])(k) &&
        act(k) !== 'delete') ||
      (inMods([
        ...STUDENT,
        'allocation',
        'staff',
        'maintenance_request',
        'inventory_item',
        'asset',
        'vendor',
        'purchase_order',
      ])(k) &&
        act(k) === 'view') ||
      dash(['finance', 'students'])(k) ||
      k === 'dashboard.view',
  },
  {
    code: 'receptionist',
    name: 'Receptionist',
    description: 'Front desk and visitors.',
    match: (k) =>
      (inMods(['visitor'])(k) && NOT_DELETE(k)) ||
      (inMods(['student', 'allocation', 'announcement'])(k) && act(k) === 'view') ||
      dash(['occupancy', 'visitors'])(k),
  },
  {
    code: 'security_guard',
    name: 'Security Guard',
    description: 'Gate and incident logging.',
    match: (k) =>
      (inMods(['visitor', 'security_incident'])(k) && ['view', 'add', 'edit'].includes(act(k))) ||
      k === 'attendance.view' ||
      dash(['visitors'])(k),
  },
  {
    code: 'maintenance_staff',
    name: 'Maintenance Staff',
    description: 'Handles complaints and repairs.',
    match: (k) =>
      (inMods(['complaint', 'maintenance_request'])(k) &&
        ['view', 'edit', 'add'].includes(act(k))) ||
      ['inventory_item.view', 'inventory_item.edit', 'asset.view'].includes(k) || // edit = issue / adjust stock
      dash(['maintenance', 'inventory'])(k),
  },
];

async function enforcedRights(ctx) {
  const rights = await PermissionRight.findAll({
    where: { organizationId: null, isEnforced: true, isActive: true },
    attributes: ['id', 'action'],
    transaction: ctx.transaction,
    include: [{ model: PermissionModule, as: 'module', required: true, attributes: ['code'] }],
  });
  return rights.map((r) => ({ id: r.id, key: `${r.module.code}.${r.action}` }));
}

/** Create the default roles for a brand-new org (idempotent). */
async function provisionSystemRoles(ctx) {
  const out = {};
  for (const t of TEMPLATES) {
    const [role] = await Role.findOrCreate({
      where: { organizationId: ctx.organizationId, code: t.code },
      defaults: {
        name: t.name,
        description: t.description,
        isSystem: true,
        isProtected: !!t.isProtected,
        grantsAll: !!t.grantsAll,
      },
      transaction: ctx.transaction,
    });
    out[t.code] = role;
  }
  await syncSystemRoles(ctx);
  return out;
}
/** Add-only: grant newly-implemented rights to system roles per template. Never removes grants. */
async function syncSystemRoles(ctx) {
  const rights = (await enforcedRights(ctx)).filter(
    (r) => isRegistered(r.key) && !isReserved(r.key),
  );
  for (const t of TEMPLATES.filter((x) => x.match)) {
    const role = await Role.findOne({
      where: { organizationId: ctx.organizationId, code: t.code },
      transaction: ctx.transaction,
    });
    if (!role) continue;
    const have = new Set(
      (
        await RolePermission.findAll({ where: { roleId: role.id }, transaction: ctx.transaction })
      ).map((p) => p.rightId),
    );
    const add = rights.filter(
      (r) => (t.match(r.key) || r.key === 'dashboard.view') && !have.has(r.id),
    );
    if (add.length)
      await RolePermission.bulkCreate(
        add.map((r) => ({ organizationId: ctx.organizationId, roleId: role.id, rightId: r.id })),
        { transaction: ctx.transaction },
      );
  }
}
/**
 * One-time backfill when the per-insight dashboard rights were introduced: every role that can already open the dashboard
 * and already holds the right that shows an insight's data receives that insight's right, so nobody loses what they saw.
 * Add-only. Run by a seeder (tracked, so it never re-adds a right an admin later removes).
 */
async function backfillDashboardInsights(ctx) {
  const rights = await enforcedRights(ctx);
  const byKey = new Map(rights.map((r) => [r.key, r.id]));
  const viewId = byKey.get('dashboard.view');
  if (!viewId) return;
  const roles = await Role.findAll({
    where: { organizationId: ctx.organizationId },
    transaction: ctx.transaction,
  });
  for (const role of roles) {
    if (role.grantsAll) continue;
    const have = new Set(
      (
        await RolePermission.findAll({ where: { roleId: role.id }, transaction: ctx.transaction })
      ).map((p) => p.rightId),
    );
    if (!have.has(viewId)) continue;
    const keys = new Set([...byKey].filter(([, id]) => have.has(id)).map(([k]) => k));
    const add = Object.entries(INSIGHT_SOURCE)
      .filter(([, src]) => src.some((k) => keys.has(k)))
      .map(([i]) => byKey.get(`dashboard.view_${i}`))
      .filter((id) => id && !have.has(id));
    if (add.length)
      await RolePermission.bulkCreate(
        add.map((rightId) => ({ organizationId: ctx.organizationId, roleId: role.id, rightId })),
        { transaction: ctx.transaction },
      );
  }
}
module.exports = { provisionSystemRoles, syncSystemRoles, backfillDashboardInsights, TEMPLATES };
