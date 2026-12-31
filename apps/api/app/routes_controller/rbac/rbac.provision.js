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
      (inMods(['mess_plan'])(k) && act(k) === 'view') ||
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
      ])(k) &&
        act(k) !== 'delete') ||
      (inMods([...STUDENT, 'allocation'])(k) && act(k) === 'view') ||
      k === 'dashboard.view',
  },
  {
    code: 'receptionist',
    name: 'Receptionist',
    description: 'Front desk and visitors.',
    match: (k) =>
      (inMods(['visitor'])(k) && NOT_DELETE(k)) ||
      (inMods(['student', 'allocation', 'announcement'])(k) && act(k) === 'view'),
  },
  {
    code: 'security_guard',
    name: 'Security Guard',
    description: 'Gate and incident logging.',
    match: (k) =>
      (inMods(['visitor', 'security_incident'])(k) && ['view', 'add', 'edit'].includes(act(k))) ||
      k === 'attendance.view',
  },
  {
    code: 'maintenance_staff',
    name: 'Maintenance Staff',
    description: 'Handles complaints and repairs.',
    match: (k) =>
      (inMods(['complaint', 'maintenance_request'])(k) &&
        ['view', 'edit', 'add'].includes(act(k))) ||
      k === 'inventory_item.view',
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
module.exports = { provisionSystemRoles, syncSystemRoles, TEMPLATES };
