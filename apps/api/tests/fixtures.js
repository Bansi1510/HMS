// Committed fixtures for HTTP-level tests; cleaned up through the OWNER connection (audit tables are append-only for hms_app).
const crypto = require('crypto');
const { Client } = require('pg');
require('dotenv').config();
const {
  sequelize,
  User,
  Organization,
  OrganizationMember,
  Role,
  UserRole,
} = require('../app/db/models');
const { withTenant } = require('../app/db/tenant');
const { signAccess } = require('../app/helpers/tokenService');
const { provisionSystemRoles } = require('../app/routes_controller/rbac/rbac.provision');

const created = { orgs: [], users: [], admins: [] };
const mobile = () => '+9160' + String(Math.floor(Math.random() * 1e8)).padStart(8, '0');

async function addUser(orgId, { type = 'staff', roleCode = null, name = 'U' } = {}) {
  const user = await User.create({ mobile: mobile(), name });
  created.users.push(user.id);
  let member;
  let roles;
  await withTenant({ organizationId: orgId, userId: user.id }, async (ctx) => {
    member = await OrganizationMember.create(
      { organizationId: orgId, userId: user.id, memberType: type },
      { transaction: ctx.transaction },
    );
    if (roleCode) {
      const role = await Role.findOne({
        where: { organizationId: orgId, code: roleCode },
        transaction: ctx.transaction,
      });
      await UserRole.create(
        { organizationId: orgId, membershipId: member.id, roleId: role.id, assignedBy: user.id },
        { transaction: ctx.transaction },
      );
    }
  });
  const sid = crypto.randomUUID();
  await sequelize.query(
    "INSERT INTO user_sessions (id,user_id,organization_id,refresh_hash,refresh_expires_at) VALUES (:sid,:uid,:oid,:h,now()+interval '1 day')",
    { replacements: { sid, uid: user.id, oid: orgId, h: crypto.randomBytes(32).toString('hex') } },
  );
  const token = signAccess({
    userId: user.id,
    organizationId: orgId,
    sessionId: sid,
    authzVersion: 1,
  });
  return { user, member, token, H: { Authorization: 'Bearer ' + token }, roles };
}

async function createOrg(label = 'T', { plan = 'premium', status = 'active', periodEnd } = {}) {
  const id = crypto.randomUUID();
  created.orgs.push(id);
  const owner = await User.create({ mobile: mobile(), name: label + ' owner' });
  created.users.push(owner.id);
  await withTenant({ organizationId: id, userId: owner.id }, async (ctx) => {
    await Organization.create(
      {
        id,
        name: label,
        slug: `${label.toLowerCase()}-${id.slice(0, 8)}`,
        status: 'active',
        ownerUserId: owner.id,
      },
      { transaction: ctx.transaction },
    );
    await provisionSystemRoles(ctx);
  });
  await setSubscription(id, { plan, status, periodEnd });
  const o = await addUser(id, {
    type: 'owner',
    roleCode: 'organization_owner',
    name: label + ' owner2',
  });
  return { id, owner: o };
}

/** Test helper: put an org on a plan/status through the OWNER connection (tenants cannot self-activate). */
async function setSubscription(
  orgId,
  { plan = 'premium', status = 'active', periodEnd, cycle = 'monthly', trialEndsAt } = {},
) {
  const c = new Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
  await c.connect();
  try {
    const end = periodEnd || new Date(Date.now() + 30 * 86400000);
    const {
      rows: [p],
    } = await c.query('SELECT id FROM plans WHERE code=$1', [plan]);
    const { rows: ex } = await c.query(
      'SELECT id FROM organization_subscriptions WHERE organization_id=$1 ORDER BY created_at DESC LIMIT 1',
      [orgId],
    );
    if (ex.length)
      await c.query(
        'UPDATE organization_subscriptions SET plan_id=$2, status=$3, billing_cycle=$4, current_period_end=$5, trial_ends_at=$6, grace_ends_at=NULL, cancel_at_period_end=false WHERE id=$1',
        [ex[0].id, p.id, status, cycle, end, trialEndsAt || (status === 'trialing' ? end : null)],
      );
    else
      await c.query(
        "INSERT INTO organization_subscriptions (organization_id, plan_id, status, billing_cycle, current_period_start, current_period_end, trial_ends_at) VALUES ($1,$2,$3,$4, now() - interval '1 day', $5, $6)",
        [orgId, p.id, status, cycle, end, trialEndsAt || (status === 'trialing' ? end : null)],
      );
    await c.query('UPDATE organizations SET authz_version = authz_version + 1 WHERE id=$1', [
      orgId,
    ]);
  } finally {
    await c.end();
  }
}
async function createAdmin(role = 'super_admin') {
  const m = '+9162' + String(Math.floor(Math.random() * 1e8)).padStart(8, '0');
  const c = new Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
  await c.connect();
  const {
    rows: [a],
  } = await c.query(
    'INSERT INTO platform_admins (mobile, name, role) VALUES ($1,$2,$3) RETURNING id',
    [m, 'Test ' + role, role],
  );
  await c.end();
  created.admins.push(a.id);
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
    await c.query(
      'DELETE FROM platform_audit_logs WHERE admin_id = ANY($1::uuid[]) OR organization_id = ANY($2::uuid[])',
      [adm, created.orgs],
    );
    await c.query('ALTER TABLE platform_audit_logs ENABLE TRIGGER USER');
    const org = created.orgs;
    const usr = created.users;
    const guarded = [
      'room_transfers',
      'deposit_transactions',
      'student_status_history',
      'rbac_audit_logs',
      'audit_logs',
      'subscription_history',
      'payment_transactions',
      'subscription_invoices',
      'fee_payments',
      'fee_payment_allocations',
      'fee_invoice_lines',
      'fee_invoices',
      'complaint_comments',
      'stock_movements',
      'asset_history',
    ];
    for (const t of guarded) await c.query(`ALTER TABLE ${t} DISABLE TRIGGER USER`);
    await c.query("DELETE FROM webhook_events WHERE event_id LIKE 'test-%'");
    for (const t of [
      'asset_history',
      'assets',
      'stock_movements',
      'purchase_order_lines',
      'purchase_orders',
      'inventory_items',
      'vendors',
      'maintenance_requests',
      'complaint_comments',
      'complaints',
      'salary_slips',
      'staff_attendance',
      'staff_members',
      'shifts',
      'visitors',
      'mess_attendance',
      'mess_subscriptions',
      'mess_menus',
      'mess_plans',
      'attendance_records',
      'leave_requests',
      'fee_payment_allocations',
      'fee_payments',
      'fines',
      'fee_invoice_lines',
      'fee_invoices',
      'expenses',
      'fee_structures',
      'fee_categories',
      'deposit_transactions',
      'security_deposits',
      'room_transfers',
      'bed_allocations',
      'student_documents',
      'student_guardians',
      'student_admissions',
      'student_status_history',
      'guardians',
      'students',
      'manual_payment_requests',
      'payment_transactions',
      'subscription_payments',
      'subscription_history',
      'subscription_invoices',
      'organization_subscriptions',
      'file_assets',
      'rbac_audit_logs',
      'audit_logs',
      'user_roles',
      'role_permissions',
      'roles',
      'permission_rights',
      'permission_modules',
      'permission_groups',
      'menu_overrides',
      'number_sequences',
      'room_facilities',
      'hostel_facilities',
      'beds',
      'rooms',
      'floors',
      'buildings',
      'hostels',
      'room_types',
      'facilities',
      'branches',
      'organization_members',
    ])
      await c.query(`DELETE FROM ${t} WHERE organization_id = ANY($1::uuid[])`, [org]);
    await c.query('DELETE FROM user_sessions WHERE user_id = ANY($1::uuid[])', [usr]);
    await c.query('DELETE FROM organizations WHERE id = ANY($1::uuid[])', [org]);
    await c.query('DELETE FROM users WHERE id = ANY($1::uuid[])', [usr]);
    for (const t of guarded) await c.query(`ALTER TABLE ${t} ENABLE TRIGGER USER`);
    await c.query('DELETE FROM platform_admin_sessions WHERE admin_id = ANY($1::uuid[])', [adm]);
    await c.query('DELETE FROM platform_admins WHERE id = ANY($1::uuid[])', [adm]);
    await c.query('COMMIT');
  } catch (e) {
    await c.query('ROLLBACK');
    throw e;
  } finally {
    await c.end();
  }
  created.orgs.length = 0;
  created.users.length = 0;
  created.admins.length = 0;
}
/** A logged-in user with NO organization yet (for registration tests). */
async function loneUser() {
  const user = await User.create({ mobile: mobile(), name: 'Lone' });
  created.users.push(user.id);
  const sid = crypto.randomUUID();
  await sequelize.query(
    "INSERT INTO user_sessions (id,user_id,refresh_hash,refresh_expires_at) VALUES (:sid,:uid,:h,now()+interval '1 day')",
    { replacements: { sid, uid: user.id, h: crypto.randomBytes(32).toString('hex') } },
  );
  const token = signAccess({
    userId: user.id,
    organizationId: null,
    sessionId: sid,
    authzVersion: 1,
  });
  return { user, H: { Authorization: 'Bearer ' + token } };
}
const trackOrg = (id) => created.orgs.push(id);
const trackUser = (id) => created.users.push(id);
module.exports = {
  setSubscription,
  createOrg,
  addUser,
  cleanup,
  loneUser,
  trackOrg,
  trackUser,
  createAdmin,
};
