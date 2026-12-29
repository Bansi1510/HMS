const { Op, QueryTypes } = require('sequelize');
const { sequelize, Role, RolePermission, PermissionRight, PermissionModule, PermissionGroup, UserRole, OrganizationMember, Organization } = require('../../db/models');
const { isRegistered, isReserved, listRegistered } = require('@hms/shared');
const { notFound, badRequest, conflict, unprocessable, forbidden } = require('../../../utils/lib/errors');
const { audit } = require('./rbac.catalogue.service');

const plain = (r) => (r ? r.get({ plain: true }) : r);
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 50);

/** Invalidate every cached permission set of the org (role/catalogue change). */
const bumpOrg = (ctx) => Organization.increment('authzVersion', { where: { id: ctx.organizationId }, transaction: ctx.transaction });
/** Invalidate one member's cache (assignment change). */
const bumpMember = (ctx, membershipId) => OrganizationMember.increment('authzVersion', { where: { id: membershipId, organizationId: ctx.organizationId }, transaction: ctx.transaction });

async function roleKeys(ctx, role) {
  if (role.grantsAll) return new Set(listRegistered().filter((k) => !isReserved(k)));
  const rows = await sequelize.query(
    `SELECT (m.code || '.' || r.action) AS key FROM role_permissions rp
       JOIN permission_rights r ON r.id = rp.right_id JOIN permission_modules m ON m.id = r.module_id
      WHERE rp.role_id = :id AND r.is_enforced`, { replacements: { id: role.id }, type: QueryTypes.SELECT, transaction: ctx.transaction });
  return new Set(rows.map((r) => r.key).filter(isRegistered));
}
const getRole = async (ctx, id) => {
  const r = await Role.findOne({ where: { id, organizationId: ctx.organizationId }, transaction: ctx.transaction });
  if (!r) throw notFound('Role not found');
  return r;
};

async function listRoles(ctx, { includeInactive = false } = {}) {
  const rows = await sequelize.query(
    `SELECT ro.*, (SELECT count(*) FROM role_permissions rp WHERE rp.role_id = ro.id)::int AS permission_count,
            (SELECT count(*) FROM user_roles ur WHERE ur.role_id = ro.id AND ur.revoked_at IS NULL)::int AS assignment_count
       FROM roles ro WHERE ro.organization_id = :org ${includeInactive ? '' : 'AND ro.is_active'} ORDER BY ro.is_system DESC, ro.name`,
    { replacements: { org: ctx.organizationId }, type: QueryTypes.SELECT, transaction: ctx.transaction });
  return rows.map((r) => ({ id: r.id, code: r.code, name: r.name, description: r.description, isSystem: r.is_system, isProtected: r.is_protected, grantsAll: r.grants_all, isActive: r.is_active, permissionCount: r.permission_count, assignmentCount: r.assignment_count }));
}
async function roleDetail(ctx, id) {
  const role = await getRole(ctx, id);
  const perms = await RolePermission.findAll({ where: { roleId: id }, transaction: ctx.transaction });
  return { ...plain(role), rightIds: perms.map((p) => p.rightId) };
}

async function createRole(ctx, d) {
  const code = slug(d.name);
  if (!code) throw badRequest('Invalid role name');
  try {
    const role = await Role.create({ organizationId: ctx.organizationId, code, name: d.name, description: d.description, createdBy: ctx.userId }, { transaction: ctx.transaction });
    await audit(ctx, 'create', 'role', role.id, null, plain(role));
    return plain(role);
  } catch (e) { if (e.name === 'SequelizeUniqueConstraintError') throw conflict('A role with this name already exists'); throw e; }
}
async function updateRole(ctx, id, d) {
  const role = await getRole(ctx, id);
  if (role.isProtected) throw unprocessable('Protected system roles cannot be modified');
  const before = plain(role);
  try { await role.update({ name: role.isSystem ? role.name : d.name ?? role.name, description: d.description ?? role.description }, { transaction: ctx.transaction }); }
  catch (e) { if (e.name === 'SequelizeUniqueConstraintError') throw conflict('A role with this name already exists'); throw e; }
  await audit(ctx, 'update', 'role', id, before, plain(role));
  return plain(role);
}
async function activeAssignments(ctx, roleId) {
  return UserRole.count({ where: { roleId, organizationId: ctx.organizationId, revokedAt: null }, transaction: ctx.transaction });
}
async function setActive(ctx, id, isActive) {
  const role = await getRole(ctx, id);
  if (role.isProtected && !isActive) throw unprocessable('Protected system roles cannot be deactivated');
  await role.update({ isActive }, { transaction: ctx.transaction });
  await audit(ctx, isActive ? 'activate' : 'deactivate', 'role', id, null, { isActive });
  await bumpOrg(ctx);
  return plain(role);
}
async function deleteRole(ctx, id) {
  const role = await getRole(ctx, id);
  if (role.isSystem) throw unprocessable('System roles cannot be deleted; deactivate instead');
  if (await activeAssignments(ctx, id)) throw unprocessable('Role is assigned to users; revoke assignments or deactivate it');
  // Assignment history must survive => only roles with no history at all are physically deleted.
  const hist = await UserRole.count({ where: { roleId: id }, transaction: ctx.transaction });
  if (hist) { await role.update({ isActive: false }, { transaction: ctx.transaction }); await audit(ctx, 'deactivate', 'role', id, null, { isActive: false }); await bumpOrg(ctx); return { deleted: false, deactivated: true }; }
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
  if (role.isProtected || role.grantsAll) throw unprocessable('This role\'s permissions are managed by the system');
  const unique = [...new Set(rightIds)];
  const rights = unique.length ? await PermissionRight.findAll({
    where: { id: unique, isActive: true, organizationId: { [Op.or]: [null, ctx.organizationId] } },
    include: [{ model: PermissionModule, as: 'module', required: true }], transaction: ctx.transaction }) : [];
  if (rights.length !== unique.length) throw badRequest('One or more rights do not exist or are inactive');
  for (const r of rights) {
    const key = `${r.module.code}.${r.action}`;
    if (!r.isEnforced || !isRegistered(key)) throw unprocessable(`Right "${key}" is not implemented by the backend and cannot be granted`);
    if (isReserved(key)) throw forbidden('Platform permissions cannot be granted by organizations');
    if (!actorPerms.keys().has(key)) throw forbidden(`You cannot grant "${key}" because you do not hold it`);
  }
  const before = (await RolePermission.findAll({ where: { roleId }, transaction: ctx.transaction })).map((p) => p.rightId);
  await RolePermission.destroy({ where: { roleId, organizationId: ctx.organizationId }, transaction: ctx.transaction });
  if (unique.length) await RolePermission.bulkCreate(unique.map((rightId) => ({ organizationId: ctx.organizationId, roleId, rightId, grantedBy: ctx.userId })), { transaction: ctx.transaction });
  await audit(ctx, 'set_permissions', 'role', roleId, { rightIds: before }, { rightIds: unique });
  await bumpOrg(ctx);
  return { roleId, rightIds: unique };
}

async function cloneRole(ctx, actorPerms, id, name) {
  const src = await getRole(ctx, id);
  if (src.grantsAll) throw unprocessable('Cannot clone an all-permissions role');
  const copy = await createRole(ctx, { name, description: src.description });
  await Role.update({ clonedFromRoleId: src.id }, { where: { id: copy.id }, transaction: ctx.transaction });
  const perms = await RolePermission.findAll({ where: { roleId: id }, transaction: ctx.transaction });
  await setRolePermissions(ctx, actorPerms, copy.id, perms.map((p) => p.rightId));
  return roleDetail(ctx, copy.id);
}

// ---------- user ↔ role ----------
async function assignRole(ctx, actor, { membershipId, roleId, hostelId = null, endsAt = null }) {
  const role = await getRole(ctx, roleId);
  if (!role.isActive) throw unprocessable('Role is inactive');
  const member = await OrganizationMember.findOne({ where: { id: membershipId, organizationId: ctx.organizationId, status: 'active' }, transaction: ctx.transaction });
  if (!member) throw notFound('Member not found');
  if (role.isProtected && !actor.isOwner) throw forbidden('Only an Organization Owner can assign this role');
  if (role.isProtected && hostelId) throw badRequest('Owner role cannot be hostel-scoped');
  // No escalation: you can only hand out what you hold (org-wide keys).
  const keys = await roleKeys(ctx, role);
  for (const k of keys) if (!actor.keys().has(k)) throw forbidden(`You cannot assign this role: it includes "${k}" which you do not hold`);
  try {
    const ur = await UserRole.create({ organizationId: ctx.organizationId, membershipId, roleId, hostelId, endsAt, assignedBy: ctx.userId }, { transaction: ctx.transaction });
    await audit(ctx, 'assign_role', 'user_role', ur.id, null, { membershipId, roleId, hostelId });
    await bumpMember(ctx, membershipId);
    return plain(ur);
  } catch (e) { if (e.name === 'SequelizeUniqueConstraintError') throw conflict('This role is already assigned'); throw e; }
}
async function revokeUserRole(ctx, actor, userRoleId) {
  const ur = await UserRole.findOne({ where: { id: userRoleId, organizationId: ctx.organizationId, revokedAt: null }, transaction: ctx.transaction });
  if (!ur) throw notFound('Assignment not found');
  const role = await getRole(ctx, ur.roleId);
  if (role.isProtected) {
    if (!actor.isOwner) throw forbidden('Only an Organization Owner can remove this role');
    // Last-owner protection: lock the active owner assignments, require another remaining one.
    const owners = await sequelize.query(
      `SELECT ur.id FROM user_roles ur JOIN organization_members m ON m.id = ur.membership_id AND m.status='active'
        WHERE ur.organization_id=:org AND ur.role_id=:role AND ur.revoked_at IS NULL FOR UPDATE OF ur`,
      { replacements: { org: ctx.organizationId, role: role.id }, type: QueryTypes.SELECT, transaction: ctx.transaction });
    if (owners.filter((o) => o.id !== ur.id).length === 0) throw unprocessable('An organization must always keep at least one owner');
  }
  await ur.update({ revokedAt: new Date(), revokedBy: ctx.userId }, { transaction: ctx.transaction });
  await audit(ctx, 'revoke_role', 'user_role', ur.id, { membershipId: ur.membershipId, roleId: ur.roleId }, null);
  await bumpMember(ctx, ur.membershipId);
  return { revoked: true };
}
async function memberRoles(ctx, membershipId, { history = false } = {}) {
  const where = { organizationId: ctx.organizationId, membershipId, ...(history ? {} : { revokedAt: null }) };
  const rows = await UserRole.findAll({ where, include: [{ model: Role, as: 'role', attributes: ['id', 'name', 'code'] }], order: [['assignedAt', 'DESC']], transaction: ctx.transaction });
  return rows.map(plain);
}
async function rbacAuditLog(ctx, limit = 100) {
  return sequelize.query('SELECT * FROM rbac_audit_logs WHERE organization_id=:org ORDER BY created_at DESC LIMIT :limit',
    { replacements: { org: ctx.organizationId, limit }, type: QueryTypes.SELECT, transaction: ctx.transaction });
}

// ---------- menu (College-ERP style: group -> module tree, filtered by permission, with Menu Order overrides) ----------
async function menuRows(ctx) {
  return sequelize.query(
    `SELECT g.id gid, g.code gcode, COALESCE(go.label, g.name) gname, COALESCE(go.icon, g.icon) gicon, COALESCE(go.sort_order, g.sort_order) gsort, COALESCE(go.is_active, true) gvisible, g.is_active gactive,
            m.id mid, m.code, COALESCE(mo.label, m.name) name, m.route_path, COALESCE(mo.icon, m.icon) icon, COALESCE(mo.sort_order, m.sort_order) msort, COALESCE(mo.is_active, true) mvisible, m.is_active mactive
       FROM permission_modules m JOIN permission_groups g ON g.id = m.group_id
       LEFT JOIN menu_overrides go ON go.node_type='group' AND go.node_id = g.id AND go.organization_id = :org
       LEFT JOIN menu_overrides mo ON mo.node_type='module' AND mo.node_id = m.id AND mo.organization_id = :org
      WHERE m.route_path IS NOT NULL ORDER BY 5, 11`,
    { replacements: { org: ctx.organizationId }, type: QueryTypes.SELECT, transaction: ctx.transaction });
}
async function buildMenu(ctx, perms) {
  const groups = new Map();
  for (const r of await menuRows(ctx)) {
    if (!r.gactive || !r.mactive || !r.gvisible || !r.mvisible) continue;
    if (!perms.can(`${r.code}.view`, { anyScope: true })) continue;
    if (!groups.has(r.gcode)) groups.set(r.gcode, { code: r.gcode, name: r.gname, icon: r.gicon, modules: [] });
    groups.get(r.gcode).modules.push({ code: r.code, name: r.name, route: r.route_path, icon: r.icon });
  }
  return [...groups.values()];
}
/** Full tree for the Menu Order screen: includes hidden nodes and the original (un-overridden) names. */
async function menuOrderTree(ctx) {
  const rows = await menuRows(ctx);
  const groups = new Map();
  for (const r of rows) {
    if (!groups.has(r.gid)) groups.set(r.gid, { id: r.gid, code: r.gcode, name: r.gname, icon: r.gicon, sortOrder: r.gsort, isActive: r.gvisible, modules: [] });
    groups.get(r.gid).modules.push({ id: r.mid, code: r.code, name: r.name, route: r.route_path, icon: r.icon, sortOrder: r.msort, isActive: r.mvisible });
  }
  return [...groups.values()].sort((a, b) => a.sortOrder - b.sortOrder);
}
async function saveMenuOrder(ctx, items) {
  for (const it of items) {
    const table = it.nodeType === 'group' ? 'permission_groups' : 'permission_modules';
    const [[ok]] = await sequelize.query(`SELECT 1 ok FROM ${table} WHERE id = :id AND (organization_id IS NULL OR organization_id = :org)`, { replacements: { id: it.nodeId, org: ctx.organizationId }, transaction: ctx.transaction });
    if (!ok) throw notFound('Menu item not found');
    await sequelize.query(
      `INSERT INTO menu_overrides (organization_id, node_type, node_id, label, icon, sort_order, is_active) VALUES (:org,:t,:id,:label,:icon,:sort,:active)
       ON CONFLICT (organization_id, node_type, node_id) DO UPDATE SET
         label = CASE WHEN :hasLabel THEN EXCLUDED.label ELSE menu_overrides.label END,
         icon = CASE WHEN :hasIcon THEN EXCLUDED.icon ELSE menu_overrides.icon END,
         sort_order = CASE WHEN :hasSort THEN EXCLUDED.sort_order ELSE menu_overrides.sort_order END,
         is_active = CASE WHEN :hasActive THEN EXCLUDED.is_active ELSE menu_overrides.is_active END`,
      { replacements: { org: ctx.organizationId, t: it.nodeType, id: it.nodeId, label: it.label ?? null, icon: it.icon ?? null, sort: it.sortOrder ?? null, active: it.isActive ?? null,
          hasLabel: it.label !== undefined, hasIcon: it.icon !== undefined, hasSort: it.sortOrder !== undefined, hasActive: it.isActive !== undefined }, transaction: ctx.transaction });
  }
  await audit(ctx, 'menu_order', 'menu', null, null, { count: items.length });
  return { saved: items.length };
}
module.exports = { listRoles, roleDetail, createRole, updateRole, setActive, deleteRole, setRolePermissions, cloneRole, assignRole, revokeUserRole, memberRoles, rbacAuditLog, buildMenu, menuOrderTree, saveMenuOrder, bumpOrg, bumpMember, roleKeys, getRole };
