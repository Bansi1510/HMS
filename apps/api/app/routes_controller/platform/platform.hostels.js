// System Admin hostel management (add / edit / delete). hms_platform has read-only access to tenant tables, so the write
// runs through the normal tenant service inside a transaction bound to the target organization (RLS stays enforced),
// as the organization's owner account, marked impersonatedBy the admin, with all rights. Plan limits still apply.
const { P } = require('../../db/platform');
const { withTenant } = require('../../db/tenant');
const { allRights } = require('../../helpers/permissionService');
const infra = require('../infrastructure/infra.service');
const { findDependents, blockedMessage } = require('../../helpers/dependents');
const { audit } = require('./platform.auth');
const { notFound, unprocessable } = require('../../../utils/lib/errors');

async function tenantCtxFor(orgId, adminId) {
  const o = await P.Organization.findByPk(orgId, { attributes: ['id', 'name', 'status'] });
  if (!o) throw notFound('Organization not found');
  if (o.status !== 'active') throw unprocessable('Only an active organization can be changed');
  const owner = await P.OrganizationMember.findOne({
    where: { organizationId: orgId, status: 'active', memberType: 'owner' },
    attributes: ['userId'],
    order: [['created_at', 'ASC']],
  });
  if (!owner) throw unprocessable('This organization has no active owner account');
  return { organizationId: orgId, userId: owner.userId, impersonatedBy: adminId };
}
async function defaultBranch(orgId) {
  const b = await P.Branch.findOne({
    where: { organizationId: orgId, status: 'active' },
    attributes: ['id'],
    order: [['created_at', 'ASC']],
  });
  if (!b) throw unprocessable('This organization has no active branch');
  return b.id;
}
const logAdmin = (a, action, h, organizationId, detail) =>
  audit({
    adminId: a.adminId,
    action,
    targetType: 'hostel',
    targetId: h,
    organizationId,
    detail,
    ip: a.ip,
    requestId: a.requestId,
  });

async function createHostel(a, d) {
  const { organizationId, ...rest } = d;
  const base = await tenantCtxFor(organizationId, a.adminId);
  const branchId = rest.branchId || (await defaultBranch(organizationId));
  const out = await withTenant(base, (ctx) => infra.createHostel(ctx, { ...rest, branchId }));
  await logAdmin(a, 'hostel.create', out.id, organizationId, { name: rest.name, code: rest.code });
  return out;
}
async function hostelOrg(id) {
  const h = await P.Hostel.findByPk(id, { attributes: ['id', 'organizationId'] });
  if (!h) throw notFound('Hostel not found');
  return h.organizationId;
}
async function updateHostel(a, id, d) {
  const orgId = await hostelOrg(id);
  const base = await tenantCtxFor(orgId, a.adminId);
  const out = await withTenant(base, (ctx) => infra.updateHostel(ctx, allRights(), id, d));
  await logAdmin(a, 'hostel.update', id, orgId, { fields: Object.keys(d) });
  return out;
}
async function deleteHostel(a, id) {
  const orgId = await hostelOrg(id);
  const base = await tenantCtxFor(orgId, a.adminId);
  const out = await withTenant(base, (ctx) => infra.deleteHostel(ctx, id));
  await logAdmin(a, 'hostel.delete', id, orgId, null);
  return out;
}
/** Safe-delete preflight for the System Admin console: what still depends on this hostel. */
async function hostelDependents(a, id) {
  const orgId = await hostelOrg(id);
  const base = await tenantCtxFor(orgId, a.adminId);
  const dependents = await withTenant(base, (ctx) => findDependents(ctx, 'hostel', id));
  return {
    entity: 'hostel',
    id,
    canDelete: dependents.length === 0,
    dependents,
    message: dependents.length ? blockedMessage('hostel', dependents) : null,
  };
}
module.exports = { createHostel, updateHostel, deleteHostel, hostelDependents };
