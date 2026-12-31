// Effective-permission engine. Default deny. A DB right only counts if its key is ALSO in the
// code registry (@hms/shared isRegistered). Cached per (org, member, orgVersion, memberVersion), so
// bumping a version (role/assignment change) invalidates instantly without cache scans.
const { Op } = require('sequelize');
const {
  UserRole,
  Role,
  RolePermission,
  PermissionRight,
  PermissionModule,
  PermissionGroup,
} = require('../db/models');
const { isRegistered, listRegistered, isReserved, groupOfModule } = require('@hms/shared');

const TTL_MS = 5 * 60 * 1000;
const MAX = 5000;
const cache = new Map();

class PermissionSet {
  constructor({ orgWide, byHostel, isOwner }) {
    this.orgWide = orgWide;
    this.byHostel = byHostel;
    this.isOwner = isOwner;
  }
  /** hostelId given: org-wide ∪ that hostel. anyScope: held in any scope (use with list filtering). else org-wide only. */
  can(key, { hostelId, anyScope } = {}) {
    if (!isRegistered(key)) return false; // unknown key => deny
    if (this.orgWide.has(key)) return true;
    if (hostelId) return !!this.byHostel.get(hostelId)?.has(key);
    if (anyScope) for (const s of this.byHostel.values()) if (s.has(key)) return true;
    return false;
  }
  hostelIdsFor(key) {
    return [...this.byHostel].filter(([, s]) => s.has(key)).map(([h]) => h);
  }
  /** Keys held org-wide (what the actor may delegate). */
  keys() {
    return this.orgWide;
  }
  anyKeys() {
    const all = new Set(this.orgWide);
    for (const s of this.byHostel.values()) s.forEach((k) => all.add(k));
    return all;
  }
}

/** Active role assignments of a membership, flattened to { is_protected, grants_all, hostel_id, key } (key null for grants-all roles). */
async function loadRows(ctx, membershipId) {
  const t = { transaction: ctx.transaction };
  const now = new Date();
  const assignments = await UserRole.findAll({
    where: {
      membershipId,
      revokedAt: null,
      startsAt: { [Op.lte]: now },
      [Op.or]: [{ endsAt: null }, { endsAt: { [Op.gt]: now } }],
    },
    include: [{ model: Role, as: 'role', required: true, where: { isActive: true } }],
    ...t,
  });
  const roleIds = [...new Set(assignments.filter((a) => !a.role.grantsAll).map((a) => a.roleId))];
  const grants = roleIds.length
    ? await RolePermission.findAll({
        where: { roleId: roleIds },
        ...t,
        include: [
          {
            model: PermissionRight,
            as: 'right',
            required: true,
            where: { isActive: true, isEnforced: true },
            include: [
              {
                model: PermissionModule,
                as: 'module',
                required: true,
                where: { isActive: true },
                include: [
                  {
                    model: PermissionGroup,
                    as: 'group',
                    required: true,
                    where: { isActive: true },
                  },
                ],
              },
            ],
          },
        ],
      })
    : [];
  const keysByRole = new Map();
  for (const g of grants) {
    if (!keysByRole.has(g.roleId)) keysByRole.set(g.roleId, []);
    keysByRole.get(g.roleId).push(`${g.right.module.code}.${g.right.action}`);
  }
  const rows = [];
  for (const a of assignments) {
    const base = {
      is_protected: a.role.isProtected,
      grants_all: a.role.grantsAll,
      hostel_id: a.hostelId,
    };
    if (a.role.grantsAll) rows.push({ ...base, key: null });
    else for (const key of keysByRole.get(a.roleId) || []) rows.push({ ...base, key });
  }
  return rows;
}

async function loadFromDb(ctx, membershipId, allowedGroups) {
  const rows = await loadRows(ctx, membershipId);
  const orgWide = new Set();
  const byHostel = new Map();
  let isOwner = false;
  const add = (hostelId, key) => {
    if (!isRegistered(key) || isReserved(key)) return;
    // Plan gating: a module whose group isn't part of the org's plan grants nothing, whatever the role says.
    if (allowedGroups && !allowedGroups.has(groupOfModule(key.slice(0, key.lastIndexOf('.')))))
      return;
    if (!hostelId) orgWide.add(key);
    else {
      if (!byHostel.has(hostelId)) byHostel.set(hostelId, new Set());
      byHostel.get(hostelId).add(key);
    }
  };
  for (const r of rows) {
    if (r.is_protected && !r.hostel_id) isOwner = true;
    if (r.grants_all) listRegistered().forEach((k) => add(r.hostel_id, k));
    else add(r.hostel_id, r.key);
  }
  return new PermissionSet({ orgWide, byHostel, isOwner });
}

/** Every registered, non-reserved right held organization-wide (Super Admin support sessions). */
function allRights() {
  return new PermissionSet({
    orgWide: new Set(listRegistered().filter((k) => !isReserved(k))),
    byHostel: new Map(),
    isOwner: true,
  });
}

/** tenant = req.tenant ({organizationId, userId, membershipId, orgVersion, memberVersion}); ctx = withTenant ctx. */
async function getPermissions(tenant, ctx) {
  const k = `${tenant.organizationId}:${tenant.membershipId}:${tenant.orgVersion}:${tenant.memberVersion}:${tenant.planKey || ''}`;
  const hit = cache.get(k);
  if (hit && hit.exp > Date.now()) return hit.set;
  const set = tenant.impersonatedBy
    ? allRights() // Super Admin support session: every registered right, org-wide, whatever the owner's role says
    : await loadFromDb(ctx, tenant.membershipId, tenant.allowedGroups);
  if (cache.size >= MAX) cache.delete(cache.keys().next().value);
  cache.set(k, { set, exp: Date.now() + TTL_MS });
  return set;
}
const clearCache = () => cache.clear();

module.exports = { getPermissions, PermissionSet, clearCache, loadFromDb, allRights };
