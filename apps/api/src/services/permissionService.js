// Effective-permission engine. Default deny. A DB right only counts if its key is ALSO in the
// code registry (@hms/shared isRegistered). Cached per (org, member, orgVersion, memberVersion), so
// bumping a version (role/assignment change) invalidates instantly without cache scans.
const { QueryTypes } = require('sequelize');
const { sequelize } = require('../db/models');
const { isRegistered, listRegistered, isReserved, groupOfModule } = require('@hms/shared');

const TTL_MS = 5 * 60 * 1000;
const MAX = 5000;
const cache = new Map();

class PermissionSet {
  constructor({ orgWide, byHostel, isOwner }) { this.orgWide = orgWide; this.byHostel = byHostel; this.isOwner = isOwner; }
  /** hostelId given: org-wide ∪ that hostel. anyScope: held in any scope (use with list filtering). else org-wide only. */
  can(key, { hostelId, anyScope } = {}) {
    if (!isRegistered(key)) return false; // unknown key => deny
    if (this.orgWide.has(key)) return true;
    if (hostelId) return !!this.byHostel.get(hostelId)?.has(key);
    if (anyScope) for (const s of this.byHostel.values()) if (s.has(key)) return true;
    return false;
  }
  hostelIdsFor(key) { return [...this.byHostel].filter(([, s]) => s.has(key)).map(([h]) => h); }
  /** Keys held org-wide (what the actor may delegate). */
  keys() { return this.orgWide; }
  anyKeys() { const all = new Set(this.orgWide); for (const s of this.byHostel.values()) s.forEach((k) => all.add(k)); return all; }
}

async function loadFromDb(ctx, membershipId, allowedGroups) {
  const rows = await sequelize.query(
    `SELECT ro.is_protected, ro.grants_all, ur.hostel_id, (m.code || '.' || r.action) AS key
       FROM user_roles ur
       JOIN roles ro ON ro.id = ur.role_id AND ro.is_active
       LEFT JOIN role_permissions rp ON rp.role_id = ro.id AND NOT ro.grants_all
       LEFT JOIN permission_rights r ON r.id = rp.right_id AND r.is_active AND r.is_enforced
       LEFT JOIN permission_modules m ON m.id = r.module_id AND m.is_active
       LEFT JOIN permission_groups g ON g.id = m.group_id AND g.is_active
      WHERE ur.membership_id = :membershipId AND ur.revoked_at IS NULL AND ur.starts_at <= now()
        AND (ur.ends_at IS NULL OR ur.ends_at > now())
        AND (ro.grants_all OR (r.id IS NOT NULL AND m.id IS NOT NULL AND g.id IS NOT NULL))`,
    { replacements: { membershipId }, type: QueryTypes.SELECT, transaction: ctx.transaction });
  const orgWide = new Set(); const byHostel = new Map(); let isOwner = false;
  const add = (hostelId, key) => {
    if (!isRegistered(key) || isReserved(key)) return;
    // Plan gating: a module whose group isn't part of the org's plan grants nothing, whatever the role says.
    if (allowedGroups && !allowedGroups.has(groupOfModule(key.slice(0, key.lastIndexOf('.'))))) return;
    if (!hostelId) orgWide.add(key);
    else { if (!byHostel.has(hostelId)) byHostel.set(hostelId, new Set()); byHostel.get(hostelId).add(key); }
  };
  for (const r of rows) {
    if (r.is_protected && !r.hostel_id) isOwner = true;
    if (r.grants_all) listRegistered().forEach((k) => add(r.hostel_id, k));
    else add(r.hostel_id, r.key);
  }
  return new PermissionSet({ orgWide, byHostel, isOwner });
}

/** tenant = req.tenant ({organizationId, userId, membershipId, orgVersion, memberVersion}); ctx = withTenant ctx. */
async function getPermissions(tenant, ctx) {
  const k = `${tenant.organizationId}:${tenant.membershipId}:${tenant.orgVersion}:${tenant.memberVersion}:${tenant.planKey || ''}`;
  const hit = cache.get(k);
  if (hit && hit.exp > Date.now()) return hit.set;
  const set = await loadFromDb(ctx, tenant.membershipId, tenant.allowedGroups);
  if (cache.size >= MAX) cache.delete(cache.keys().next().value);
  cache.set(k, { set, exp: Date.now() + TTL_MS });
  return set;
}
const clearCache = () => cache.clear();

module.exports = { getPermissions, PermissionSet, clearCache, loadFromDb };
