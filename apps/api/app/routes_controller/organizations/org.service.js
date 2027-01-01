const crypto = require('crypto');
const { Op } = require('sequelize');
const {
  sequelize,
  User,
  Organization,
  OrganizationMember,
  Role,
  UserRole,
  Branch,
} = require('../../db/models');
const { pick } = require('../../helpers/rowify');
const { withTenant } = require('../../db/tenant');
const { provisionSystemRoles } = require('../rbac/rbac.provision');
const { audit } = require('../rbac/rbac.catalogue.service');
const roles = require('../rbac/rbac.roles.service');
const { conflict, notFound, unprocessable, badRequest } = require('../../../utils/lib/errors');
const billing = require('../billing/billing.core');
const { assertNoDependents } = require('../../helpers/dependents');
const plans = require('../billing/plan.service');
const plain = (r) => (r ? r.get({ plain: true }) : r);

const slugify = (s) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60) || 'org';

/**
 * Self-service registration: the authenticated user becomes Owner of a brand-new organization.
 * One transaction: org + owner membership + system roles + owner assignment + default branch.
 * The new org id is generated server-side; nothing tenant-related is taken from the client.
 */
async function registerOrganization(userId, d) {
  const id = crypto.randomUUID();
  const slug = `${slugify(d.name)}-${id.slice(0, 6)}`;
  return withTenant({ organizationId: id, userId }, async (ctx) => {
    const t = ctx.transaction;
    const org = await Organization.create(
      {
        id,
        name: d.name,
        slug,
        status: 'active',
        ownerUserId: userId,
        email: d.email,
        phone: d.phone,
        city: d.city,
        state: d.state,
      },
      { transaction: t },
    );
    const member = await OrganizationMember.create(
      { organizationId: id, userId, memberType: 'owner' },
      { transaction: t },
    );
    const provisioned = await provisionSystemRoles(ctx);
    await UserRole.create(
      {
        organizationId: id,
        membershipId: member.id,
        roleId: provisioned.organization_owner.id,
        assignedBy: userId,
      },
      { transaction: t },
    );
    await Branch.create(
      { organizationId: id, code: 'MAIN', name: 'Main Branch', createdBy: userId },
      { transaction: t },
    );
    await billing.startTrial(billing.executor(sequelize, t), id, userId);
    await audit(ctx, 'register_organization', 'organization', id, null, { name: d.name });
    return { organization: plain(org), membershipId: member.id };
  });
}

const getProfile = async (ctx) =>
  pick(await Organization.findByPk(ctx.organizationId, { transaction: ctx.transaction }), [
    'id',
    'name',
    'slug',
    'status',
    'timezone',
    'currency',
    'email',
    'phone',
    'address',
    'city',
    'state',
    'pincode',
    'created_at',
  ]);
async function updateProfile(ctx, d) {
  const org = await Organization.findOne({
    where: { id: ctx.organizationId },
    transaction: ctx.transaction,
  });
  const before = await getProfile(ctx);
  await org.update(d, { transaction: ctx.transaction });
  await audit(ctx, 'update_profile', 'organization', ctx.organizationId, before, d);
  return getProfile(ctx);
}

// ---- branches ----
const BR = [
  'id',
  'code',
  'name',
  'address',
  'city',
  'state',
  'pincode',
  'phone',
  'email',
  'status',
  'created_at',
];
const branchDto = (b) => pick(b, BR);
async function listBranches(ctx, { q, page = 1, limit = 20 }) {
  const lim = Math.min(Number(limit) || 20, 100);
  const pg = Math.max(Number(page) || 1, 1);
  const where = { organizationId: ctx.organizationId };
  if (q) where[Op.or] = [{ name: { [Op.iLike]: `%${q}%` } }, { code: { [Op.iLike]: `%${q}%` } }];
  const { rows, count } = await Branch.findAndCountAll({
    where,
    order: [['name', 'ASC']],
    limit: lim,
    offset: (pg - 1) * lim,
    transaction: ctx.transaction,
  });
  return { rows: rows.map(branchDto), meta: { page: pg, limit: lim, total: count } };
}
const dupBranch = (e) => {
  if (e.name === 'SequelizeUniqueConstraintError') throw conflict('Branch code already exists');
  throw e;
};
async function createBranch(ctx, d) {
  await plans.assertWithinLimit(ctx, 'max_branches', 1);
  try {
    const b = await Branch.create(
      {
        address: null,
        city: null,
        state: null,
        pincode: null,
        phone: null,
        email: null,
        ...d,
        organizationId: ctx.organizationId,
        createdBy: ctx.userId,
      },
      { transaction: ctx.transaction },
    );
    const r = branchDto(b);
    await audit(ctx, 'create', 'branch', r.id, null, r);
    return r;
  } catch (e) {
    return dupBranch(e);
  }
}
async function updateBranch(ctx, id, d) {
  if (!Object.keys(d).length) throw badRequest('Nothing to update');
  const b = await Branch.findOne({
    where: { id, organizationId: ctx.organizationId },
    transaction: ctx.transaction,
  });
  if (!b) throw notFound('Branch not found');
  try {
    await b.update(d, { transaction: ctx.transaction });
  } catch (e) {
    dupBranch(e);
  }
  await audit(ctx, 'update', 'branch', id, null, d);
  return branchDto(b);
}
async function deleteBranch(ctx, id) {
  const target = await Branch.findOne({
    where: { id, organizationId: ctx.organizationId },
    transaction: ctx.transaction,
    lock: ctx.transaction.LOCK.UPDATE,
  });
  if (!target) throw notFound('Branch not found');
  if (
    (await Branch.count({
      where: { organizationId: ctx.organizationId },
      transaction: ctx.transaction,
    })) <= 1
  )
    throw unprocessable('An organization must keep at least one branch');
  await assertNoDependents(ctx, 'branch', id, target.name);
  await target.update({ status: 'inactive' }, { transaction: ctx.transaction });
  await target.destroy({ transaction: ctx.transaction });
  await audit(ctx, 'delete', 'branch', id, null, null);
  return { deleted: true };
}

// ---- members (users of the organization) ----
async function listMembers(ctx, { q, page = 1, limit = 20 }) {
  const lim = Math.min(Number(limit) || 20, 100);
  const pg = Math.max(Number(page) || 1, 1);
  const where = { organizationId: ctx.organizationId, status: { [Op.ne]: 'removed' } };
  if (q)
    where[Op.or] = [
      { '$User.name$': { [Op.iLike]: `%${q}%` } },
      { '$User.mobile$': { [Op.iLike]: `%${q}%` } },
    ];
  const { rows, count } = await OrganizationMember.findAndCountAll({
    where,
    include: [{ model: User, required: true, attributes: ['name', 'mobile', 'email'] }],
    limit: lim,
    offset: (pg - 1) * lim,
    transaction: ctx.transaction,
    order: [
      [User, 'name', 'ASC NULLS LAST'],
      [User, 'mobile', 'ASC'],
    ],
  });
  const assigned = rows.length
    ? await UserRole.findAll({
        where: { membershipId: rows.map((m) => m.id), revokedAt: null },
        include: [{ model: Role, as: 'role', required: true, attributes: ['id', 'name'] }],
        transaction: ctx.transaction,
      })
    : [];
  const byMember = {};
  for (const a of assigned)
    (byMember[a.membershipId] ||= []).push({ id: a.role.id, name: a.role.name });
  return {
    rows: rows.map((m) => ({
      id: m.id,
      member_type: m.memberType,
      status: m.status,
      joined_at: m.joinedAt,
      name: m.User.name,
      mobile: m.User.mobile,
      email: m.User.email,
      roles: byMember[m.id] || [],
    })),
    meta: { page: pg, limit: lim, total: count },
  };
}
/** Add (or re-activate) a person by mobile number. Creates the global user if the number is new. */
async function addMember(ctx, actor, d) {
  // `users` is global (no RLS); look up / create outside tenant scope rules but inside this transaction.
  let user = await User.findOne({ where: { mobile: d.mobile }, transaction: ctx.transaction });
  if (!user)
    user = await User.create(
      { mobile: d.mobile, name: d.name, email: d.email },
      { transaction: ctx.transaction },
    );
  let m = await OrganizationMember.findOne({
    where: { organizationId: ctx.organizationId, userId: user.id },
    transaction: ctx.transaction,
  });
  if (m && m.status === 'active') throw conflict('This person is already a member');
  await plans.assertWithinLimit(ctx, 'max_users', 1);
  if (m)
    await m.update(
      { status: 'active', memberType: d.memberType },
      { transaction: ctx.transaction },
    );
  else
    m = await OrganizationMember.create(
      { organizationId: ctx.organizationId, userId: user.id, memberType: d.memberType },
      { transaction: ctx.transaction },
    );
  await audit(ctx, 'add_member', 'organization_member', m.id, null, {
    mobile: d.mobile.slice(0, -4).replace(/\d/g, '*') + d.mobile.slice(-4),
    memberType: d.memberType,
  });
  for (const roleId of d.roleIds || [])
    await roles.assignRole(ctx, actor, { membershipId: m.id, roleId });
  return { id: m.id, userId: user.id, memberType: m.memberType, status: m.status };
}
async function setMemberStatus(ctx, actor, id, status) {
  const m = await OrganizationMember.findOne({
    where: { id, organizationId: ctx.organizationId },
    transaction: ctx.transaction,
  });
  if (!m) throw notFound('Member not found');
  if (m.userId === ctx.userId) throw unprocessable('You cannot change your own status');
  const hasOwner = await UserRole.count({
    where: { membershipId: id, revokedAt: null },
    include: [
      { model: Role, as: 'role', required: true, where: { isProtected: true }, attributes: [] },
    ],
    transaction: ctx.transaction,
  });
  if (hasOwner && status !== 'active') throw unprocessable('Remove the Owner role first');
  await m.update({ status, authzVersion: m.authzVersion + 1 }, { transaction: ctx.transaction });
  await audit(ctx, 'member_status', 'organization_member', id, null, { status });
  return { id, status };
}
module.exports = {
  registerOrganization,
  getProfile,
  updateProfile,
  listBranches,
  createBranch,
  updateBranch,
  deleteBranch,
  listMembers,
  addMember,
  setMemberStatus,
  Role,
};
