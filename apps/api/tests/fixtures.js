// Committed fixtures for HTTP-level tests; cleaned up through the OWNER connection (audit tables are append-only for hms_app).
const crypto = require('crypto');
const { Client } = require('pg');
require('dotenv').config();
const { sequelize, User, Organization, OrganizationMember, Role, UserRole } = require('../src/db/models');
const { withTenant } = require('../src/db/tenant');
const { signAccess } = require('../src/services/tokenService');
const { provisionSystemRoles } = require('../src/modules/rbac/rbac.provision');

const created = { orgs: [], users: [], admins: [] };
const mobile = () => '+9160' + String(Math.floor(Math.random() * 1e8)).padStart(8, '0');

async function addUser(orgId, { type = 'staff', roleCode = null, name = 'U' } = {}) {
  const user = await User.create({ mobile: mobile(), name });
  created.users.push(user.id);
  let member; let roles;
  await withTenant({ organizationId: orgId, userId: user.id }, async (ctx) => {
    member = await OrganizationMember.create({ organizationId: orgId, userId: user.id, memberType: type }, { transaction: ctx.transaction });
    if (roleCode) {
      const role = await Role.findOne({ where: { organizationId: orgId, code: roleCode }, transaction: ctx.transaction });
      await UserRole.create({ organizationId: orgId, membershipId: member.id, roleId: role.id, assignedBy: user.id }, { transaction: ctx.transaction });
    }
  });
  const sid = crypto.randomUUID();
  await sequelize.query(
    "INSERT INTO user_sessions (id,user_id,organization_id,refresh_hash,refresh_expires_at) VALUES (:sid,:uid,:oid,:h,now()+interval '1 day')",
    { replacements: { sid, uid: user.id, oid: orgId, h: crypto.randomBytes(32).toString('hex') } });
  const token = signAccess({ userId: user.id, organizationId: orgId, sessionId: sid, authzVersion: 1 });
  return { user, member, token, H: { Authorization: 'Bearer ' + token }, roles };
}

async function createOrg(label = 'T') {
  const id = crypto.randomUUID();
  created.orgs.push(id);
  const owner = await User.create({ mobile: mobile(), name: label + ' owner' });
  created.users.push(owner.id);
  await withTenant({ organizationId: id, userId: owner.id }, async (ctx) => {
    await Organization.create({ id, name: label, slug: `${label.toLowerCase()}-${id.slice(0, 8)}`, status: 'active', ownerUserId: owner.id }, { transaction: ctx.transaction });
    await provisionSystemRoles(ctx);
  });
  const o = await addUser(id, { type: 'owner', roleCode: 'organization_owner', name: label + ' owner2' });
  return { id, owner: o };
}

async function createAdmin(role = 'super_admin') {
  const m = '+9162' + String(Math.floor(Math.random() * 1e8)).padStart(8, '0');
  const c = new Client({ connectionString: process.env.MIGRATION_DATABASE_URL }); await c.connect();
  const { rows: [a] } = await c.query('INSERT INTO platform_admins (mobile, name, role) VALUES ($1,$2,$3) RETURNING id', [m, 'Test ' + role, role]);
  await c.end(); created.admins.push(a.id);
  return { id: a.id, mobile: m };
}
async function cleanup() {
  if (!created.orgs.length && !created.users.length && !created.admins.length) return;
  const c = new Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
  await c.connect();
  try {
    await c.query('BEGIN');
    const adm = created.admins;
    await c.query('ALTER TABLE platform_audit_logs DISABLE TRIGGER USER');
    await c.query('DELETE FROM platform_audit_logs WHERE admin_id = ANY($1::uuid[]) OR organization_id = ANY($2::uuid[])', [adm, created.orgs]);
    await c.query('ALTER TABLE platform_audit_logs ENABLE TRIGGER USER');
    await c.query('DELETE FROM platform_admin_sessions WHERE admin_id = ANY($1::uuid[])', [adm]);
    await c.query('DELETE FROM platform_admins WHERE id = ANY($1::uuid[])', [adm]);
    const org = created.orgs; const usr = created.users;
    for (const t of ['rbac_audit_logs', 'audit_logs']) await c.query(`ALTER TABLE ${t} DISABLE TRIGGER USER`);
    for (const t of ['rbac_audit_logs', 'audit_logs', 'user_roles', 'role_permissions', 'roles', 'permission_rights', 'permission_modules', 'permission_groups', 'menu_overrides', 'branches', 'organization_members'])
      await c.query(`DELETE FROM ${t} WHERE organization_id = ANY($1::uuid[])`, [org]);
    await c.query('DELETE FROM user_sessions WHERE user_id = ANY($1::uuid[])', [usr]);
    await c.query('DELETE FROM organizations WHERE id = ANY($1::uuid[])', [org]);
    await c.query('DELETE FROM users WHERE id = ANY($1::uuid[])', [usr]);
    for (const t of ['rbac_audit_logs', 'audit_logs']) await c.query(`ALTER TABLE ${t} ENABLE TRIGGER USER`);
    await c.query('COMMIT');
  } catch (e) { await c.query('ROLLBACK'); throw e; } finally { await c.end(); }
  created.orgs.length = 0; created.users.length = 0; created.admins.length = 0;
}
/** A logged-in user with NO organization yet (for registration tests). */
async function loneUser() {
  const user = await User.create({ mobile: mobile(), name: 'Lone' });
  created.users.push(user.id);
  const sid = crypto.randomUUID();
  await sequelize.query("INSERT INTO user_sessions (id,user_id,refresh_hash,refresh_expires_at) VALUES (:sid,:uid,:h,now()+interval '1 day')", { replacements: { sid, uid: user.id, h: crypto.randomBytes(32).toString('hex') } });
  const token = signAccess({ userId: user.id, organizationId: null, sessionId: sid, authzVersion: 1 });
  return { user, H: { Authorization: 'Bearer ' + token } };
}
const trackOrg = (id) => created.orgs.push(id);
const trackUser = (id) => created.users.push(id);
module.exports = { createOrg, addUser, cleanup, loneUser, trackOrg, trackUser, createAdmin };
