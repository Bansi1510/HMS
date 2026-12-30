const { Op } = require('sequelize');
const { countBy } = require('../../helpers/query');
const { snakeAll } = require('../../helpers/rowify');
const {
  RbacAuditLog,
  MenuOverride,
  Role,
  RolePermission,
  PermissionRight,
  PermissionModule,
  PermissionGroup,
  UserRole,
  OrganizationMember,
  Organization,
} = require('../../db/models');
const { isRegistered, isReserved, listRegistered } = require('@hms/shared');
const {
  notFound,
  badRequest,
  conflict,
  unprocessable,
  forbidden,
} = require('../../../utils/lib/errors');
const { audit } = require('./rbac.catalogue.service');

const plain = (r) => (r ? r.get({ plain: true }) : r);
const slug = (s) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 50);

/** Invalidate every cached permission set of the org (role/catalogue change). */
const bumpOrg = (ctx) =>
  Organization.increment('authzVersion', {
    where: { id: ctx.organizationId },
    transaction: ctx.transaction,
  });
/** Invalidate one member's cache (assignment change). */
const bumpMember = (ctx, membershipId) =>
  OrganizationMember.increment('authzVersion', {
    where: { id: membershipId, organizationId: ctx.organizationId },
    transaction: ctx.transaction,
  });

async function roleKeys(ctx, role) {
  if (role.grantsAll) return new Set(listRegistered().filter((k) => !isReserved(k)));
  const rows = await RolePermission.findAll({
    where: { roleId: role.id },
    transaction: ctx.transaction,
    include: [
      {
        model: PermissionRight,
        as: 'right',
        required: true,
        where: { isEnforced: true },
        include: [{ model: PermissionModule, as: 'module', required: true, attributes: ['code'] }],
      },
    ],
  });
  return new Set(rows.map((r) => `${r.right.module.code}.${r.right.action}`).filter(isRegistered));
}
const getRole = async (ctx, id) => {
  const r = await Role.findOne({
    where: { id, organizationId: ctx.organizationId },
    transaction: ctx.transaction,
  });
  if (!r) throw notFound('Role not found');
  return r;
};

async function listRoles(ctx, { includeInactive = false } = {}) {
  const roles = await Role.findAll({
    where: { organizationId: ctx.organizationId, ...(includeInactive ? {} : { isActive: true }) },
    order: [
      ['isSystem', 'DESC'],
      ['name', 'ASC'],
    ],
    transaction: ctx.transaction,
  });
  const ids = roles.map((r) => r.id);
  const t = { transaction: ctx.transaction };
  const perms = await countBy(RolePermission, { roleId: ids }, 'role_id', t);
  const assigns = await countBy(UserRole, { roleId: ids, revokedAt: null }, 'role_id', t);
  return roles.map((r) => ({
    id: r.id,
    code: r.code,
    name: r.name,
    description: r.description,
    isSystem: r.isSystem,
    isProtected: r.isProtected,
    grantsAll: r.grantsAll,
    isActive: r.isActive,
    permissionCount: perms[r.id] || 0,
    assignmentCount: assigns[r.id] || 0,
  }));
}
async function roleDetail(ctx, id) {
  const role = await getRole(ctx, id);
  const perms = await RolePermission.findAll({
    where: { roleId: id },
    transaction: ctx.transaction,
  });
  return { ...plain(role), rightIds: perms.map((p) => p.rightId) };
}

async function createRole(ctx, d) {
  const code = slug(d.name);
  if (!code) throw badRequest('Invalid role name');
  try {
    const role = await Role.create(
      {
        organizationId: ctx.organizationId,
        code,
        name: d.name,
        description: d.description,
        createdBy: ctx.userId,
      },
      { transaction: ctx.transaction },
    );
    await audit(ctx, 'create', 'role', role.id, null, plain(role));
    return plain(role);
  } catch (e) {
    if (e.name === 'SequelizeUniqueConstraintError')
      throw conflict('A role with this name already exists');
    throw e;
  }
}
async function updateRole(ctx, id, d) {
  const role = await getRole(ctx, id);
  if (role.isProtected) throw unprocessable('Protected system roles cannot be modified');
  const before = plain(role);
  try {
    await role.update(
      {
        name: role.isSystem ? role.name : (d.name ?? role.name),
        description: d.description ?? role.description,
      },
      { transaction: ctx.transaction },
    );
  } catch (e) {
    if (e.name === 'SequelizeUniqueConstraintError')
      throw conflict('A role with this name already exists');
    throw e;
  }
  await audit(ctx, 'update', 'role', id, before, plain(role));
  return plain(role);
}
async function activeAssignments(ctx, roleId) {
  return UserRole.count({
    where: { roleId, organizationId: ctx.organizationId, revokedAt: null },
    transaction: ctx.transaction,
  });
}
async function setActive(ctx, id, isActive) {
  const role = await getRole(ctx, id);
  if (role.isProtected && !isActive)
    throw unprocessable('Protected system roles cannot be deactivated');
  await role.update({ isActive }, { transaction: ctx.transaction });
  await audit(ctx, isActive ? 'activate' : 'deactivate', 'role', id, null, { isActive });
  await bumpOrg(ctx);
  return plain(role);
}
async function deleteRole(ctx, id) {
  const role = await getRole(ctx, id);
  if (role.isSystem) throw unprocessable('System roles cannot be deleted; deactivate instead');
  if (await activeAssignments(ctx, id))
    throw unprocessable('Role is assigned to users; revoke assignments or deactivate it');
  // Assignment history must survive => only roles with no history at all are physically deleted.
  const hist = await UserRole.count({ where: { roleId: id }, transaction: ctx.transaction });
  if (hist) {
    await role.update({ isActive: false }, { transaction: ctx.transaction });
    await audit(ctx, 'deactivate', 'role', id, null, { isActive: false });
    await bumpOrg(ctx);
    return { deleted: false, deactivated: true };
  }
  await role.destroy({ transaction: ctx.transaction });
  await audit(ctx, 'delete', 'role', id, plain(role), null);
  return { deleted: true };
}

/**
 * Replace a role's rights. Guards: rights must be enforced, non-reserved, visible to the org, and the
 * ACTOR must hold every right they grant (no privilege escalation).
 */
async function setRolePermissions(ctx, actorPerms, roleId, rightIds) {
  const role = await getRole(ctx, roleId);
  if (role.isProtected || role.grantsAll)
    throw unprocessable("This role's permissions are managed by the system");
  const unique = [...new Set(rightIds)];
  const rights = unique.length
    ? await PermissionRight.findAll({
        where: {
          id: unique,
          isActive: true,
          organizationId: { [Op.or]: [null, ctx.organizationId] },
        },
        include: [{ model: PermissionModule, as: 'module', required: true }],
        transaction: ctx.transaction,
      })
    : [];
  if (rights.length !== unique.length)
    throw badRequest('One or more rights do not exist or are inactive');
  for (const r of rights) {
    const key = `${r.module.code}.${r.action}`;
    if (!r.isEnforced || !isRegistered(key))
      throw unprocessable(`Right "${key}" is not implemented by the backend and cannot be granted`);
    if (isReserved(key)) throw forbidden('Platform permissions cannot be granted by organizations');
    if (!actorPerms.keys().has(key))
      throw forbidden(`You cannot grant "${key}" because you do not hold it`);
  }
  const before = (
    await RolePermission.findAll({ where: { roleId }, transaction: ctx.transaction })
  ).map((p) => p.rightId);
  await RolePermission.destroy({
    where: { roleId, organizationId: ctx.organizationId },
    transaction: ctx.transaction,
  });
  if (unique.length)
    await RolePermission.bulkCreate(
      unique.map((rightId) => ({
        organizationId: ctx.organizationId,
        roleId,
        rightId,
        grantedBy: ctx.userId,
      })),
      { transaction: ctx.transaction },
    );
  await audit(ctx, 'set_permissions', 'role', roleId, { rightIds: before }, { rightIds: unique });
  await bumpOrg(ctx);
  return { roleId, rightIds: unique };
}

async function cloneRole(ctx, actorPerms, id, name) {
  const src = await getRole(ctx, id);
  if (src.grantsAll) throw unprocessable('Cannot clone an all-permissions role');
  const copy = await createRole(ctx, { name, description: src.description });
  await Role.update(
    { clonedFromRoleId: src.id },
    { where: { id: copy.id }, transaction: ctx.transaction },
  );
  const perms = await RolePermission.findAll({
    where: { roleId: id },
    transaction: ctx.transaction,
  });
  await setRolePermissions(
    ctx,
    actorPerms,
    copy.id,
    perms.map((p) => p.rightId),
  );
  return roleDetail(ctx, copy.id);
}

// ---------- user ↔ role ----------
async function assignRole(ctx, actor, { membershipId, roleId, hostelId = null, endsAt = null }) {
  const role = await getRole(ctx, roleId);
  if (!role.isActive) throw unprocessable('Role is inactive');
  const member = await OrganizationMember.findOne({
    where: { id: membershipId, organizationId: ctx.organizationId, status: 'active' },
    transaction: ctx.transaction,
  });
  if (!member) throw notFound('Member not found');
  if (role.isProtected && !actor.isOwner)
    throw forbidden('Only an Organization Owner can assign this role');
  if (role.isProtected && hostelId) throw badRequest('Owner role cannot be hostel-scoped');
  // No escalation: you can only hand out what you hold (org-wide keys).
  const keys = await roleKeys(ctx, role);
  for (const k of keys)
    if (!actor.keys().has(k))
      throw forbidden(`You cannot assign this role: it includes "${k}" which you do not hold`);
  try {
    const ur = await UserRole.create(
      {
        organizationId: ctx.organizationId,
        membershipId,
        roleId,
        hostelId,
        endsAt,
        assignedBy: ctx.userId,
      },
      { transaction: ctx.transaction },
    );
    await audit(ctx, 'assign_role', 'user_role', ur.id, null, { membershipId, roleId, hostelId });
    await bumpMember(ctx, membershipId);
    return plain(ur);
  } catch (e) {
    if (e.name === 'SequelizeUniqueConstraintError')
      throw conflict('This role is already assigned');
    throw e;
  }
}
async function revokeUserRole(ctx, actor, userRoleId) {
  const ur = await UserRole.findOne({
    where: { id: userRoleId, organizationId: ctx.organizationId, revokedAt: null },
    transaction: ctx.transaction,
  });
  if (!ur) throw notFound('Assignment not found');
  const role = await getRole(ctx, ur.roleId);
  if (role.isProtected) {
    if (!actor.isOwner) throw forbidden('Only an Organization Owner can remove this role');
    // Last-owner protection: lock the active owner assignments, require another remaining one.
    const owners = await UserRole.findAll({
      where: { organizationId: ctx.organizationId, roleId: role.id, revokedAt: null },
      attributes: ['id'],
      transaction: ctx.transaction,
      include: [
        {
          model: OrganizationMember,
          as: 'membership',
          required: true,
          attributes: [],
          where: { status: 'active' },
        },
      ],
      lock: { level: ctx.transaction.LOCK.UPDATE, of: UserRole },
    });
    if (owners.filter((o) => o.id !== ur.id).length === 0)
      throw unprocessable('An organization must always keep at least one owner');
  }
  await ur.update(
    { revokedAt: new Date(), revokedBy: ctx.userId },
    { transaction: ctx.transaction },
  );
  await audit(
    ctx,
    'revoke_role',
    'user_role',
    ur.id,
    { membershipId: ur.membershipId, roleId: ur.roleId },
    null,
  );
  await bumpMember(ctx, ur.membershipId);
  return { revoked: true };
}
async function memberRoles(ctx, membershipId, { history = false } = {}) {
  const where = {
    organizationId: ctx.organizationId,
    membershipId,
    ...(history ? {} : { revokedAt: null }),
  };
  const rows = await UserRole.findAll({
    where,
    include: [{ model: Role, as: 'role', attributes: ['id', 'name', 'code'] }],
    order: [['assignedAt', 'DESC']],
    transaction: ctx.transaction,
  });
  return rows.map(plain);
}
async function rbacAuditLog(ctx, limit = 100) {
  return snakeAll(
    await RbacAuditLog.findAll({
      where: { organizationId: ctx.organizationId },
      order: [['created_at', 'DESC']],
      limit,
      transaction: ctx.transaction,
    }),
  );
}

// ---------- menu (College-ERP style: group -> module tree, filtered by permission, with Menu Order overrides) ----------
/** Every routed module with its group, merged with this organization's Menu Order overrides, ordered by group then module. */
async function menuRows(ctx) {
  const mods = await PermissionModule.findAll({
    where: { routePath: { [Op.ne]: null } },
    include: [{ model: PermissionGroup, as: 'group', required: true }],
    transaction: ctx.transaction,
  });
  const ov = new Map(
    (
      await MenuOverride.findAll({
        where: { organizationId: ctx.organizationId },
        transaction: ctx.transaction,
      })
    ).map((o) => [`${o.nodeType}:${o.nodeId}`, o]),
  );
  const pick = (o, k, d) => (o && o[k] !== null && o[k] !== undefined ? o[k] : d);
  return mods
    .map((m) => {
      const g = m.group;
      const go = ov.get(`group:${g.id}`);
      const mo = ov.get(`module:${m.id}`);
      return {
        gid: g.id,
        gcode: g.code,
        gname: pick(go, 'label', g.name),
        gicon: pick(go, 'icon', g.icon),
        gsort: pick(go, 'sortOrder', g.sortOrder),
        gvisible: pick(go, 'isActive', true),
        gactive: g.isActive,
        mid: m.id,
        code: m.code,
        name: pick(mo, 'label', m.name),
        route_path: m.routePath,
        icon: pick(mo, 'icon', m.icon),
        msort: pick(mo, 'sortOrder', m.sortOrder),
        mvisible: pick(mo, 'isActive', true),
        mactive: m.isActive,
      };
    })
    .sort((a, b) => a.gsort - b.gsort || a.msort - b.msort);
}
async function buildMenu(ctx, perms) {
  const groups = new Map();
  for (const r of await menuRows(ctx)) {
    if (!r.gactive || !r.mactive || !r.gvisible || !r.mvisible) continue;
    if (!perms.can(`${r.code}.view`, { anyScope: true })) continue;
    if (!groups.has(r.gcode))
      groups.set(r.gcode, { code: r.gcode, name: r.gname, icon: r.gicon, modules: [] });
    groups
      .get(r.gcode)
      .modules.push({ code: r.code, name: r.name, route: r.route_path, icon: r.icon });
  }
  return [...groups.values()];
}
/** Full tree for the Menu Order screen: includes hidden nodes and the original (un-overridden) names. */
async function menuOrderTree(ctx) {
  const rows = await menuRows(ctx);
  const groups = new Map();
  for (const r of rows) {
    if (!groups.has(r.gid))
      groups.set(r.gid, {
        id: r.gid,
        code: r.gcode,
        name: r.gname,
        icon: r.gicon,
        sortOrder: r.gsort,
        isActive: r.gvisible,
        modules: [],
      });
    groups
      .get(r.gid)
      .modules.push({
        id: r.mid,
        code: r.code,
        name: r.name,
        route: r.route_path,
        icon: r.icon,
        sortOrder: r.msort,
        isActive: r.mvisible,
      });
  }
  return [...groups.values()].sort((a, b) => a.sortOrder - b.sortOrder);
}
async function saveMenuOrder(ctx, items) {
  const t = { transaction: ctx.transaction };
  for (const it of items) {
    const Node = it.nodeType === 'group' ? PermissionGroup : PermissionModule;
    if (
      !(await Node.count({
        where: { id: it.nodeId, organizationId: { [Op.or]: [null, ctx.organizationId] } },
        ...t,
      }))
    )
      throw notFound('Menu item not found');
    const fields = {};
    for (const k of ['label', 'icon', 'sortOrder', 'isActive'])
      if (it[k] !== undefined) fields[k] = it[k]; // only what the caller sent
    const existing = await MenuOverride.findOne({
      where: { organizationId: ctx.organizationId, nodeType: it.nodeType, nodeId: it.nodeId },
      ...t,
    });
    if (existing) await existing.update(fields, t);
    else
      await MenuOverride.create(
        { organizationId: ctx.organizationId, nodeType: it.nodeType, nodeId: it.nodeId, ...fields },
        t,
      );
  }
  await audit(ctx, 'menu_order', 'menu', null, null, { count: items.length });
  return { saved: items.length };
}
module.exports = {
  listRoles,
  roleDetail,
  createRole,
  updateRole,
  setActive,
  deleteRole,
  setRolePermissions,
  cloneRole,
  assignRole,
  revokeUserRole,
  memberRoles,
  rbacAuditLog,
  buildMenu,
  menuOrderTree,
  saveMenuOrder,
  bumpOrg,
  bumpMember,
  roleKeys,
  getRole,
};
