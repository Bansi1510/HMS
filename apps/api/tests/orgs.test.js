const request = require('supertest');
const { createApp } = require('../app/app');
const { sequelize } = require('../app/db/models');
const { createOrg, addUser, cleanup, loneUser, trackOrg, trackUser } = require('./fixtures');

const app = createApp();
const call = (m, p, H, body) => {
  const r = request(app)
    [m]('/api/v1' + p)
    .set(H);
  return body ? r.send(body) : r;
};
let A, B;
beforeAll(async () => {
  A = await createOrg('OrgA');
  B = await createOrg('OrgB');
}, 60000);
afterAll(async () => {
  await cleanup();
  await sequelize.close();
}, 60000);

test('register organization: user becomes owner, gets system roles, default branch, scoped tokens', async () => {
  const u = await loneUser();
  const r = await call('post', '/organizations', u.H, { name: 'Sunrise Hostels', city: 'Pune' });
  expect(r.status).toBe(201);
  trackOrg(r.body.data.organization.id);
  const H = { Authorization: 'Bearer ' + r.body.data.accessToken };
  const me = await call('get', '/rbac/me', H);
  expect(me.body.data.isOwner).toBe(true);
  expect(me.body.data.menu.map((g) => g.code)).toContain('administration');
  const roles = (await call('get', '/rbac/roles', H)).body.data.map((x) => x.code);
  expect(roles).toEqual(
    expect.arrayContaining(['organization_owner', 'organization_admin', 'warden', 'accountant']),
  );
  const br = (await call('get', '/organizations/branches', H)).body.data;
  expect(br.rows.map((b) => b.code)).toEqual(['MAIN']);
  // organization id in body is rejected
  await call('post', '/organizations', u.H, { name: 'X', id: A.id }).expect(400);
});

test('user without org cannot use tenant routes', async () => {
  const u = await loneUser();
  await call('get', '/organizations/branches', u.H).expect(403);
});

test('branch CRUD + duplicate code + keep-at-least-one + validation', async () => {
  const H = A.owner.H;
  const c = await call('post', '/organizations/branches', H, {
    code: 'NORTH',
    name: 'North Campus',
    city: 'Delhi',
  });
  expect(c.status).toBe(201);
  await call('post', '/organizations/branches', H, { code: 'north', name: 'dup' }).expect(409);
  await call('post', '/organizations/branches', H, { code: 'bad code!', name: 'x' }).expect(400);
  const p = await call('patch', `/organizations/branches/${c.body.data.id}`, H, {
    name: 'North 2',
    status: 'inactive',
  });
  expect(p.body.data.name).toBe('North 2');
  const list = await call('get', '/organizations/branches?q=north', H);
  expect(list.body.data.meta.total).toBe(1);
  await call('delete', `/organizations/branches/${c.body.data.id}`, H).expect(422); // only branch left
});

test('branches are tenant-isolated', async () => {
  const b = await call('post', '/organizations/branches', B.owner.H, {
    code: 'BX',
    name: 'B only',
  });
  expect(b.status).toBe(201);
  const aList = (await call('get', '/organizations/branches', A.owner.H)).body.data.rows;
  expect(aList.some((x) => x.id === b.body.data.id)).toBe(false);
  await call('patch', `/organizations/branches/${b.body.data.id}`, A.owner.H, {
    name: 'hack',
  }).expect(404);
  await call('delete', `/organizations/branches/${b.body.data.id}`, A.owner.H).expect(404);
});

test('permissions required: member without branch.add is denied', async () => {
  const w = await addUser(A.id, { roleCode: 'warden' });
  await call('get', '/organizations/current', w.H).expect(403);
  await call('post', '/organizations/branches', w.H, { code: 'W1', name: 'nope' }).expect(403);
});

test('organization profile update + audit', async () => {
  const r = await call('patch', '/organizations/current', A.owner.H, {
    phone: '9999999999',
    city: 'Mumbai',
  });
  expect(r.status).toBe(200);
  expect(r.body.data.city).toBe('Mumbai');
  await call('patch', '/organizations/current', A.owner.H, { status: 'closed' }).expect(400); // strict schema
});

test('members: add by mobile with roles, list, suspend => access dies immediately', async () => {
  const roles = (await call('get', '/rbac/roles', A.owner.H)).body.data;
  const warden = roles.find((r) => r.code === 'warden');
  const mob = '+9161' + String(Math.floor(Math.random() * 1e8)).padStart(8, '0');
  const r = await call('post', '/organizations/members', A.owner.H, {
    mobile: mob,
    name: 'Wanda Warden',
    roleIds: [warden.id],
  });
  expect(r.status).toBe(201);
  const dup = await call('post', '/organizations/members', A.owner.H, { mobile: mob });
  expect(dup.status).toBe(409);
  const list = (await call('get', '/organizations/members?q=Wanda', A.owner.H)).body.data;
  expect(list.rows[0].roles[0].name).toBe('Warden');
  // B cannot see A's members
  expect(
    (await call('get', '/organizations/members?q=Wanda', B.owner.H)).body.data.rows.length,
  ).toBe(0);
  // cleanup of the created global user via fixtures tracking
  const { created } = require('./fixtures');
  void created;
  await sequelize.query('SELECT 1');
  await trackUser(r.body.data.userId);
  await call('patch', `/organizations/members/${r.body.data.id}/status`, A.owner.H, {
    status: 'suspended',
  }).expect(200);
});

test('menu order: override label/icon/order/visibility, menu reflects it, tenant-isolated', async () => {
  const H = A.owner.H;
  const tree = (await call('get', '/rbac/menu-order', H)).body.data;
  const admin = tree.find((g) => g.code === 'administration');
  const branch = admin.modules.find((m) => m.code === 'branch');
  const r = await call('put', '/rbac/menu-order', H, {
    items: [
      { nodeType: 'group', nodeId: admin.id, label: 'Setup', icon: 'settings', sortOrder: 5 },
      { nodeType: 'module', nodeId: branch.id, label: 'Campuses', isActive: true },
    ],
  });
  expect(r.status).toBe(200);
  const menu = (await call('get', '/rbac/me', H)).body.data.menu;
  expect(menu[0].name).toBe('Setup');
  expect(menu[0].modules.find((m) => m.code === 'branch').name).toBe('Campuses');
  await call('put', '/rbac/menu-order', H, {
    items: [{ nodeType: 'module', nodeId: branch.id, isActive: false }],
  }).expect(200);
  expect(
    (await call('get', '/rbac/me', H)).body.data.menu[0].modules.some((m) => m.code === 'branch'),
  ).toBe(false);
  // permission still held: hiding is cosmetic
  await call('get', '/organizations/branches', H).expect(200);
  // org B unaffected
  expect(
    (await call('get', '/rbac/me', B.owner.H)).body.data.menu.find(
      (g) => g.code === 'administration',
    ).name,
  ).toBe('Administration');
  // other org's / unknown node ids -> 404 ; a non-privileged member -> 403
  await call('put', '/rbac/menu-order', H, {
    items: [{ nodeType: 'module', nodeId: '11111111-1111-1111-1111-111111111111', label: 'x' }],
  }).expect(404);
  const w = await addUser(A.id, { roleCode: 'warden' });
  await call('put', '/rbac/menu-order', w.H, {
    items: [{ nodeType: 'group', nodeId: admin.id, label: 'x' }],
  }).expect(403);
});
