const crypto = require('crypto');
const { QueryTypes } = require('sequelize');
const { sequelize, User, Organization, OrganizationMember, Role, UserRole } = require('../../db/models');
const { withTenant } = require('../../db/tenant');
const { provisionSystemRoles } = require('../rbac/rbac.provision');
const { audit } = require('../rbac/rbac.catalogue.service');
const roles = require('../rbac/rbac.roles.service');
const { conflict, notFound, unprocessable, badRequest } = require('../../../utils/lib/errors');
const billing = require('../billing/billing.core');
const plans = require('../billing/plan.service');
const plain = (r) => (r ? r.get({ plain: true }) : r);

const slugify = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'org';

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
    const org = await Organization.create({ id, name: d.name, slug, status: 'active', ownerUserId: userId, email: d.email, phone: d.phone, city: d.city, state: d.state }, { transaction: t });
    const member = await OrganizationMember.create({ organizationId: id, userId, memberType: 'owner' }, { transaction: t });
    const provisioned = await provisionSystemRoles(ctx);
    await UserRole.create({ organizationId: id, membershipId: member.id, roleId: provisioned.organization_owner.id, assignedBy: userId }, { transaction: t });
    await sequelize.query('INSERT INTO branches (organization_id, code, name, created_by) VALUES (:org,:code,:name,:u)', { replacements: { org: id, code: 'MAIN', name: 'Main Branch', u: userId }, transaction: t });
    await billing.startTrial(billing.executor(sequelize, t), id, userId);
    await audit(ctx, 'register_organization', 'organization', id, null, { name: d.name });
    return { organization: plain(org), membershipId: member.id };
  });
}

const getProfile = async (ctx) => {
  const [o] = await sequelize.query('SELECT id,name,slug,status,timezone,currency,email,phone,address,city,state,pincode,created_at FROM organizations WHERE id=:id', { replacements: { id: ctx.organizationId }, type: QueryTypes.SELECT, transaction: ctx.transaction });
  return o;
};
async function updateProfile(ctx, d) {
  const org = await Organization.findOne({ where: { id: ctx.organizationId }, transaction: ctx.transaction });
  const before = await getProfile(ctx);
  await org.update(d, { transaction: ctx.transaction });
  await audit(ctx, 'update_profile', 'organization', ctx.organizationId, before, d);
  return getProfile(ctx);
}

// ---- branches ----
const BR = 'id, code, name, address, city, state, pincode, phone, email, status, created_at';
async function listBranches(ctx, { q, page = 1, limit = 20 }) {
  const lim = Math.min(Number(limit) || 20, 100); const off = (Math.max(Number(page) || 1, 1) - 1) * lim;
  const like = q ? `%${q}%` : null;
  const rows = await sequelize.query(`SELECT ${BR} FROM branches WHERE organization_id=:org AND deleted_at IS NULL AND (:like::text IS NULL OR name ILIKE :like OR code ILIKE :like) ORDER BY name LIMIT :lim OFFSET :off`,
    { replacements: { org: ctx.organizationId, like, lim, off }, type: QueryTypes.SELECT, transaction: ctx.transaction });
  const [{ count }] = await sequelize.query('SELECT count(*)::int count FROM branches WHERE organization_id=:org AND deleted_at IS NULL AND (:like::text IS NULL OR name ILIKE :like OR code ILIKE :like)',
    { replacements: { org: ctx.organizationId, like }, type: QueryTypes.SELECT, transaction: ctx.transaction });
  return { rows, meta: { page: Math.max(Number(page) || 1, 1), limit: lim, total: count } };
}
async function createBranch(ctx, d) {
  await plans.assertWithinLimit(ctx, 'max_branches', 1);
  try {
    const [r] = await sequelize.query(
      `INSERT INTO branches (organization_id, code, name, address, city, state, pincode, phone, email, created_by) VALUES (:org,:code,:name,:address,:city,:state,:pincode,:phone,:email,:u) RETURNING ${BR}`,
      { replacements: { org: ctx.organizationId, u: ctx.userId, address: null, city: null, state: null, pincode: null, phone: null, email: null, ...d }, type: QueryTypes.SELECT, transaction: ctx.transaction });
    await audit(ctx, 'create', 'branch', r.id, null, r);
    return r;
  } catch (e) { if (e.name === 'SequelizeUniqueConstraintError' || /branches_org_code_uq/.test(e.message)) throw conflict('Branch code already exists'); throw e; }
}
async function updateBranch(ctx, id, d) {
  const keys = Object.keys(d); if (!keys.length) throw badRequest('Nothing to update');
  const set = keys.map((k) => `${k}=:${k}`).join(',');
  const [r] = await sequelize.query(`UPDATE branches SET ${set} WHERE id=:id AND organization_id=:org AND deleted_at IS NULL RETURNING ${BR}`,
    { replacements: { ...d, id, org: ctx.organizationId }, type: QueryTypes.SELECT, transaction: ctx.transaction }).catch((e) => { if (/branches_org_code_uq/.test(e.message)) throw conflict('Branch code already exists'); throw e; });
  if (!r) throw notFound('Branch not found');
  await audit(ctx, 'update', 'branch', id, null, d);
  return r;
}
async function deleteBranch(ctx, id) {
  const [target] = await sequelize.query('SELECT id FROM branches WHERE id=:id AND organization_id=:org AND deleted_at IS NULL FOR UPDATE', { replacements: { id, org: ctx.organizationId }, type: QueryTypes.SELECT, transaction: ctx.transaction });
  if (!target) throw notFound('Branch not found');
  const [{ n }] = await sequelize.query('SELECT count(*)::int n FROM branches WHERE organization_id=:org AND deleted_at IS NULL', { replacements: { org: ctx.organizationId }, type: QueryTypes.SELECT, transaction: ctx.transaction });
  if (n <= 1) throw unprocessable('An organization must keep at least one branch');
  // Hostels (Phase 8) will block deletion while attached; soft delete keeps history.
  await sequelize.query("UPDATE branches SET deleted_at=now(), status='inactive' WHERE id=:id AND organization_id=:org", { replacements: { id, org: ctx.organizationId }, transaction: ctx.transaction });
  await audit(ctx, 'delete', 'branch', id, null, null);
  return { deleted: true };
}

// ---- members (users of the organization) ----
async function listMembers(ctx, { q, page = 1, limit = 20 }) {
  const lim = Math.min(Number(limit) || 20, 100); const off = (Math.max(Number(page) || 1, 1) - 1) * lim; const like = q ? `%${q}%` : null;
  const base = `FROM organization_members m JOIN users u ON u.id = m.user_id WHERE m.organization_id=:org AND m.status <> 'removed' AND (:like::text IS NULL OR u.name ILIKE :like OR u.mobile ILIKE :like)`;
  const rows = await sequelize.query(
    `SELECT m.id, m.member_type, m.status, m.joined_at, u.name, u.mobile, u.email,
       COALESCE((SELECT json_agg(json_build_object('id', r.id, 'name', r.name)) FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE ur.membership_id = m.id AND ur.revoked_at IS NULL), '[]') AS roles
     ${base} ORDER BY u.name NULLS LAST, u.mobile LIMIT :lim OFFSET :off`, { replacements: { org: ctx.organizationId, like, lim, off }, type: QueryTypes.SELECT, transaction: ctx.transaction });
  const [{ count }] = await sequelize.query(`SELECT count(*)::int count ${base}`, { replacements: { org: ctx.organizationId, like }, type: QueryTypes.SELECT, transaction: ctx.transaction });
  return { rows, meta: { page: Math.max(Number(page) || 1, 1), limit: lim, total: count } };
}
/** Add (or re-activate) a person by mobile number. Creates the global user if the number is new. */
async function addMember(ctx, actor, d) {
  // `users` is global (no RLS); look up / create outside tenant scope rules but inside this transaction.
  let user = await User.findOne({ where: { mobile: d.mobile }, transaction: ctx.transaction });
  if (!user) user = await User.create({ mobile: d.mobile, name: d.name, email: d.email }, { transaction: ctx.transaction });
  let m = await OrganizationMember.findOne({ where: { organizationId: ctx.organizationId, userId: user.id }, transaction: ctx.transaction });
  if (m && m.status === 'active') throw conflict('This person is already a member');
  await plans.assertWithinLimit(ctx, 'max_users', 1);
  if (m) await m.update({ status: 'active', memberType: d.memberType }, { transaction: ctx.transaction });
  else m = await OrganizationMember.create({ organizationId: ctx.organizationId, userId: user.id, memberType: d.memberType }, { transaction: ctx.transaction });
  await audit(ctx, 'add_member', 'organization_member', m.id, null, { mobile: d.mobile.slice(0, -4).replace(/\d/g, '*') + d.mobile.slice(-4), memberType: d.memberType });
  for (const roleId of d.roleIds || []) await roles.assignRole(ctx, actor, { membershipId: m.id, roleId });
  return { id: m.id, userId: user.id, memberType: m.memberType, status: m.status };
}
async function setMemberStatus(ctx, actor, id, status) {
  const m = await OrganizationMember.findOne({ where: { id, organizationId: ctx.organizationId }, transaction: ctx.transaction });
  if (!m) throw notFound('Member not found');
  if (m.userId === ctx.userId) throw unprocessable('You cannot change your own status');
  const hasOwner = await sequelize.query(`SELECT 1 FROM user_roles ur JOIN roles r ON r.id=ur.role_id AND r.is_protected WHERE ur.membership_id=:id AND ur.revoked_at IS NULL`, { replacements: { id }, type: QueryTypes.SELECT, transaction: ctx.transaction });
  if (hasOwner.length && status !== 'active') throw unprocessable('Remove the Owner role first');
  await m.update({ status, authzVersion: m.authzVersion + 1 }, { transaction: ctx.transaction });
  await audit(ctx, 'member_status', 'organization_member', id, null, { status });
  return { id, status };
}
module.exports = { registerOrganization, getProfile, updateProfile, listBranches, createBranch, updateBranch, deleteBranch, listMembers, addMember, setMemberStatus, Role };
