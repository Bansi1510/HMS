const request = require('supertest');
const { createApp } = require('../app/app');
const { sequelize } = require('../app/db/models');
const { withTenant } = require('../app/db/tenant');
const { loadFromDb, clearCache } = require('../app/helpers/permissionService');
const requirePermission = require('../app/middlewares/requirePermission');
const { createOrg, addUser, cleanup } = require('./fixtures');

const app = createApp();
const api = (m, p, H, body) => {
  const r = request(app)
    [m]('/api/v1/rbac' + p)
    .set(H);
  return body ? r.send(body) : r;
};
let A, B, plainA;
beforeAll(async () => {
  A = await createOrg('Alpha');
  B = await createOrg('Beta');
  plainA = await addUser(A.id);
}, 60000);
afterAll(async () => {
  await cleanup();
  await sequelize.close();
}, 60000);

const rightId = async (H, key) => {
  const [mod, action] = [key.slice(0, key.lastIndexOf('.')), key.slice(key.lastIndexOf('.') + 1)];
  const tree = (await api('get', '/catalogue', H)).body.data;
  for (const g of tree)
    for (const m of g.modules)
      if (m.code === mod) {
        const r = m.rights.find((x) => x.action === action);
        if (r) return r.id;
      }
  throw new Error('right not found ' + key);
};

test('owner gets menu + permissions from /rbac/me', async () => {
  const r = await api('get', '/me', A.owner.H);
  expect(r.status).toBe(200);
  expect(r.body.data.isOwner).toBe(true);
  expect(r.body.data.permissions).toContain('role.view');
  expect(r.body.data.menu.map((g) => g.code)).toContain('administration');
  // unimplemented modules never appear in permissions or menu
  expect(r.body.data.permissions.some((k) => k.startsWith('notification_template.'))).toBe(false);
  expect(r.body.data.permissions.some((k) => k.startsWith('platform'))).toBe(false);
});

test('default deny: member with no roles gets 403 and an empty menu', async () => {
  await api('get', '/roles', plainA.H).expect(403);
  const me = await api('get', '/me', plainA.H);
  expect(me.body.data.permissions).toEqual([]);
  expect(me.body.data.menu).toEqual([]);
});

test('unauthenticated -> 401', async () => {
  await request(app).get('/api/v1/rbac/roles').expect(401);
});

test('cross-tenant: org A cannot see or touch org B roles/assignments', async () => {
  const bRoles = (await api('get', '/roles', B.owner.H)).body.data;
  const bRole = bRoles.find((r) => r.code === 'warden');
  const aRoles = (await api('get', '/roles', A.owner.H)).body.data;
  expect(aRoles.some((r) => r.id === bRole.id)).toBe(false);
  await api('get', `/roles/${bRole.id}`, A.owner.H).expect(404);
  await api('patch', `/roles/${bRole.id}`, A.owner.H, { name: 'pwned' }).expect(404);
  await api('post', `/roles/${bRole.id}/deactivate`, A.owner.H).expect(404);
  // assign B's role to A's member / A's role to B's member
  const aWarden = aRoles.find((r) => r.code === 'warden');
  await api('post', `/members/${plainA.member.id}/roles`, A.owner.H, { roleId: bRole.id }).expect(
    404,
  );
  await api('post', `/members/${B.owner.member.id}/roles`, A.owner.H, {
    roleId: aWarden.id,
  }).expect(404);
  // B's custom catalogue is invisible to A
  const g = await api('post', '/groups', B.owner.H, { code: 'beta_only', name: 'Beta Only' });
  expect(g.status).toBe(201);
  const aTree = (await api('get', '/catalogue', A.owner.H)).body.data;
  expect(aTree.some((x) => x.code === 'beta_only')).toBe(false);
  await api('patch', `/groups/${g.body.data.id}`, A.owner.H, { name: 'x' }).expect(404);
});

test('role assignment takes effect immediately, revoke too (cache invalidation), history kept', async () => {
  const roles = (await api('get', '/roles', A.owner.H)).body.data;
  const admin = roles.find((r) => r.code === 'organization_admin');
  await api('get', '/roles', plainA.H).expect(403);
  const asg = await api('post', `/members/${plainA.member.id}/roles`, A.owner.H, {
    roleId: admin.id,
  });
  expect(asg.status).toBe(201);
  await api('get', '/roles', plainA.H).expect(200); // same token, no re-login
  await api('delete', `/user-roles/${asg.body.data.id}`, A.owner.H).expect(200);
  await api('get', '/roles', plainA.H).expect(403);
  const hist = (await api('get', `/members/${plainA.member.id}/roles?history=true`, A.owner.H)).body
    .data;
  expect(hist.length).toBe(1);
  expect(hist[0].revokedAt).toBeTruthy();
});

test('unimplemented / reserved rights cannot be granted', async () => {
  const role = (await api('post', '/roles', A.owner.H, { name: 'Custom One' })).body.data;
  const studentView = await rightId(A.owner.H, 'notification_template.view'); // exists in catalogue, NOT implemented
  const r = await api('put', `/roles/${role.id}/permissions`, A.owner.H, {
    rightIds: [studentView],
  });
  expect(r.status).toBe(422);
  const ok = await api('put', `/roles/${role.id}/permissions`, A.owner.H, {
    rightIds: [await rightId(A.owner.H, 'role.view')],
  });
  expect(ok.status).toBe(200);
});

test('a DB-created right on a custom module is stored but never enforceable', async () => {
  const g = (await api('post', '/groups', A.owner.H, { code: 'custom_g', name: 'Custom G' })).body
    .data;
  const m = (
    await api('post', '/modules', A.owner.H, {
      groupId: g.id,
      code: 'custom_mod',
      name: 'Custom Mod',
      routePath: '/custom',
    })
  ).body.data;
  const r = (
    await api('post', '/rights', A.owner.H, { moduleId: m.id, action: 'view', name: 'View' })
  ).body.data;
  expect(r.isEnforced).toBe(false);
  const role = (await api('post', '/roles', A.owner.H, { name: 'Custom Two' })).body.data;
  await api('put', `/roles/${role.id}/permissions`, A.owner.H, { rightIds: [r.id] }).expect(422);
  // even forced into the DB, the registry blocks it at evaluation time
  await sequelize.transaction(async (t) => {
    await sequelize.query("select set_config('app.org_id', :o, true)", {
      replacements: { o: A.id },
      transaction: t,
    });
    await sequelize.query('UPDATE permission_rights SET is_enforced = true WHERE id = :id', {
      replacements: { id: r.id },
      transaction: t,
    });
    await sequelize.query(
      'INSERT INTO role_permissions (organization_id, role_id, right_id) VALUES (:o,:role,:r)',
      { replacements: { o: A.id, role: role.id, r: r.id }, transaction: t },
    );
    await sequelize.query(
      'INSERT INTO user_roles (organization_id, membership_id, role_id) VALUES (:o,:m,:role)',
      { replacements: { o: A.id, m: plainA.member.id, role: role.id }, transaction: t },
    );
  });
  const perms = await withTenant({ organizationId: A.id, userId: plainA.user.id }, (ctx) =>
    loadFromDb(ctx, plainA.member.id),
  );
  expect(perms.can('custom_mod.view')).toBe(false);
  expect(perms.anyKeys().size).toBe(0);
});

test('reserved/platform codes and system-code shadowing are rejected', async () => {
  await api('post', '/groups', A.owner.H, { code: 'platform_x', name: 'P' }).expect(400);
  const tree = (await api('get', '/catalogue', A.owner.H)).body.data;
  const sysGroup = tree.find((g) => g.code === 'administration');
  await api('post', '/modules', A.owner.H, {
    groupId: sysGroup.id,
    code: 'role',
    name: 'Shadow',
  }).expect(409);
  await api('post', '/modules', A.owner.H, {
    groupId: sysGroup.id,
    code: 'platform_admin',
    name: 'Shadow',
  }).expect(400);
  // system rows cannot be edited by tenants
  await api('patch', `/groups/${sysGroup.id}`, A.owner.H, { name: 'Hacked' }).expect(404);
});

test('privilege escalation blocked: cannot grant rights you do not hold', async () => {
  const roles = (await api('get', '/roles', A.owner.H)).body.data;
  const editor = (await api('post', '/roles', A.owner.H, { name: 'Role Editor' })).body.data;
  await api('put', `/roles/${editor.id}/permissions`, A.owner.H, {
    rightIds: [
      await rightId(A.owner.H, 'role.view'),
      await rightId(A.owner.H, 'role.assign_permission'),
      await rightId(A.owner.H, 'user_role.add'),
    ],
  }).expect(200);
  const eve = await addUser(A.id);
  await api('post', `/members/${eve.member.id}/roles`, A.owner.H, { roleId: editor.id }).expect(
    201,
  );
  // Eve holds role.assign_permission but not role.delete: she can't build a role containing it
  const mine = (await api('post', '/roles', A.owner.H, { name: 'Eve Target' })).body.data;
  const deny = await api('put', `/roles/${mine.id}/permissions`, eve.H, {
    rightIds: [await rightId(A.owner.H, 'role.delete')],
  });
  expect(deny.status).toBe(403);
  // nor assign the all-powerful admin / owner role to herself
  const admin = roles.find((r) => r.code === 'organization_admin');
  const owner = roles.find((r) => r.code === 'organization_owner');
  await api('post', `/members/${eve.member.id}/roles`, eve.H, { roleId: admin.id }).expect(403);
  await api('post', `/members/${eve.member.id}/roles`, eve.H, { roleId: owner.id }).expect(403);
});

test('protected owner role: immutable; last owner cannot be removed; system roles cannot be deleted', async () => {
  const roles = (await api('get', '/roles', A.owner.H)).body.data;
  const owner = roles.find((r) => r.code === 'organization_owner');
  expect(owner.isProtected).toBe(true);
  await api('post', `/roles/${owner.id}/deactivate`, A.owner.H).expect(422);
  await api('patch', `/roles/${owner.id}`, A.owner.H, { name: 'x' }).expect(422);
  await api('put', `/roles/${owner.id}/permissions`, A.owner.H, { rightIds: [] }).expect(422);
  const warden = roles.find((r) => r.code === 'warden');
  await api('delete', `/roles/${warden.id}`, A.owner.H).expect(422);
  const mine = (await api('get', `/members/${A.owner.member.id}/roles`, A.owner.H)).body.data;
  const ownerAssignment = mine.find((x) => x.roleId === owner.id);
  const r = await api('delete', `/user-roles/${ownerAssignment.id}`, A.owner.H);
  expect(r.status).toBe(422);
  expect(r.body.error.message).toMatch(/at least one owner/);
});

test('deactivating a role removes access immediately; clone copies permissions', async () => {
  const role = (await api('post', '/roles', A.owner.H, { name: 'Viewer Role' })).body.data;
  await api('put', `/roles/${role.id}/permissions`, A.owner.H, {
    rightIds: [await rightId(A.owner.H, 'role.view')],
  }).expect(200);
  const u = await addUser(A.id);
  await api('post', `/members/${u.member.id}/roles`, A.owner.H, { roleId: role.id }).expect(201);
  await api('get', '/roles', u.H).expect(200);
  const clone = await api('post', `/roles/${role.id}/clone`, A.owner.H, { name: 'Viewer Copy' });
  expect(clone.status).toBe(201);
  expect(clone.body.data.rightIds.length).toBe(1);
  await api('post', `/roles/${role.id}/deactivate`, A.owner.H).expect(200);
  await api('get', '/roles', u.H).expect(403);
  await api('post', `/members/${u.member.id}/roles`, A.owner.H, { roleId: role.id }).expect(422);
});

test('hostel-scoped assignment only applies inside that hostel', async () => {
  const hostel = '22222222-2222-2222-2222-222222222222';
  const roles = (await api('get', '/roles', A.owner.H)).body.data;
  const warden = roles.find((r) => r.code === 'organization_admin');
  const u = await addUser(A.id);
  const r = await api('post', `/members/${u.member.id}/roles`, A.owner.H, {
    roleId: warden.id,
    hostelId: hostel,
  });
  expect(r.status).toBe(201);
  clearCache();
  const perms = await withTenant({ organizationId: A.id, userId: u.user.id }, (ctx) =>
    loadFromDb(ctx, u.member.id),
  );
  expect(perms.can('role.view')).toBe(false); // org-wide: no
  expect(perms.can('role.view', { hostelId: hostel })).toBe(true);
  expect(perms.can('role.view', { hostelId: '33333333-3333-3333-3333-333333333333' })).toBe(false);
  expect(perms.can('role.view', { anyScope: true })).toBe(true);
});

test('requirePermission refuses unregistered keys at route build time; unknown keys are denied', () => {
  expect(() => requirePermission('notification_template.view')).toThrow(/not a registered/);
  expect(() => requirePermission('platform.manage')).toThrow(/not a registered/);
  expect(() => requirePermission('role.view')).not.toThrow();
});

test('input validation: bad ids and extra fields rejected', async () => {
  await api('get', '/roles/not-a-uuid', A.owner.H).expect(400);
  await api('post', '/roles', A.owner.H, { name: 'ok', organizationId: B.id }).expect(400); // strict: org id from body is rejected
  await api('post', '/roles', A.owner.H, { name: '' }).expect(400);
});

test('every RBAC change is audited', async () => {
  const logs = (await api('get', '/audit', A.owner.H)).body.data;
  const actions = new Set(logs.map((l) => l.action));
  ['create', 'assign_role', 'revoke_role', 'set_permissions', 'deactivate'].forEach((a) =>
    expect(actions.has(a)).toBe(true),
  );
});
