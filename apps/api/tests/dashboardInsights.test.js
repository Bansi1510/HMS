// Per-insight dashboard rights: every block is computed/returned only for a caller holding its dashboard.view_* right.
const request = require('supertest');
const { createApp } = require('../app/app');
const { sequelize } = require('../app/db/models');
const { createOrg, addUser, cleanup } = require('./fixtures');

const app = createApp();
let A, B, H1, H2;
const api = (m, p, H, body) => {
  const r = request(app)
    [m]('/api/v1' + p)
    .set(H);
  return body ? r.send(body) : r;
};
const rightId = async (H, key) => {
  const [mod, action] = [key.slice(0, key.lastIndexOf('.')), key.slice(key.lastIndexOf('.') + 1)];
  const tree = (await api('get', '/rbac/catalogue', H)).body.data;
  for (const g of tree)
    for (const m of g.modules)
      if (m.code === mod) {
        const r = m.rights.find((x) => x.action === action);
        if (r) return r.id;
      }
  throw new Error('right not found ' + key);
};
/** A member holding a custom role with exactly these rights (optionally limited to one hostel). */
async function member(rights, hostelId = null) {
  const u = await addUser(A.id);
  const role = (await api('post', '/rbac/roles', A.owner.H, { name: 'R' + Math.random() })).body
    .data;
  const rightIds = [];
  for (const k of rights) rightIds.push(await rightId(A.owner.H, k));
  await api('put', `/rbac/roles/${role.id}/permissions`, A.owner.H, { rightIds }).expect(200);
  const r = await api('post', `/rbac/members/${u.member.id}/roles`, A.owner.H, {
    roleId: role.id,
    ...(hostelId ? { hostelId } : {}),
  });
  expect(r.status).toBe(201);
  return u;
}
const dash = (u, q = '') => api('get', '/dashboard' + q, u.H);
const BLOCKS = [
  'beds',
  'students',
  'movement',
  'upcoming',
  'admissions',
  'pendingDocuments',
  'deposits',
  'subscription',
  'activity',
  'financeInsights',
  'paymentModes',
  'expenseCategories',
  'absentees',
  'mess',
  'visitors',
  'staff',
  'maintenance',
  'inventory',
];
const present = (d) => BLOCKS.filter((k) => d[k] !== undefined);

beforeAll(async () => {
  A = await createOrg('InsA');
  B = await createOrg('InsB');
  const br = await api('post', '/organizations/branches', A.owner.H, { code: 'M', name: 'Main' });
  const mk = async (code) =>
    (
      await api('post', '/hostels', A.owner.H, {
        branchId: br.body.data.id,
        code,
        name: 'Hostel ' + code,
        type: 'boys',
      })
    ).body.data;
  H1 = await mk('I1');
  H2 = await mk('I2');
}, 120000);
afterAll(async () => {
  await cleanup();
  await sequelize.close();
}, 60000);

test('owner sees every insight block, including the new staff / maintenance / inventory ones', async () => {
  const d = (await dash(A.owner)).body.data;
  for (const k of [
    'beds',
    'students',
    'financeInsights',
    'mess',
    'visitors',
    'staff',
    'maintenance',
    'inventory',
  ])
    expect(d[k]).toBeDefined();
  expect(d.staff).toMatchObject({ active: 0 });
  expect(d.maintenance.complaints.open).toBe(0);
  expect(d.inventory.lowStockCount).toBe(0);
});

test('a member with only dashboard.view gets no insight blocks at all', async () => {
  const u = await member(['dashboard.view']);
  const r = await dash(u);
  expect(r.status).toBe(200);
  expect(present(r.body.data)).toEqual([]);
  const h = await api('get', `/dashboard/hostels/${H1.id}`, u.H);
  expect(h.status).toBe(200);
  expect(Object.keys(h.body.data).sort()).toEqual(['generatedAt', 'hostel']);
});

test.each([
  ['view_staff', ['staff']],
  ['view_maintenance', ['maintenance']],
  ['view_inventory', ['inventory']],
  ['view_occupancy', ['beds', 'movement', 'upcoming']],
  ['view_students', ['students', 'admissions', 'pendingDocuments']],
  ['view_visitors', ['visitors']],
  ['view_mess', ['mess']],
  ['view_finance', ['deposits', 'financeInsights', 'paymentModes', 'expenseCategories']],
])(
  'dashboard.%s unlocks only its own blocks',
  async (right, blocks) => {
    const u = await member(['dashboard.view', 'dashboard.' + right]);
    const d = (await dash(u)).body.data;
    expect(present(d).sort()).toEqual([...blocks].sort());
  },
  60000,
);

test('the range query is validated and applied', async () => {
  const u = await member(['dashboard.view', 'dashboard.view_finance']);
  for (const r of ['month', '30d', 'year']) expect((await dash(u, '?range=' + r)).status).toBe(200);
  expect((await dash(u, '?range=forever')).status).toBeGreaterThanOrEqual(400);
});

test('hostel dashboard: a hostel-scoped role sees only its hostel, and only its rights', async () => {
  const u = await member(['dashboard.view', 'dashboard.view_occupancy'], H1.id);
  const own = await api('get', `/dashboard/hostels/${H1.id}`, u.H);
  expect(own.status).toBe(200);
  expect(own.body.data.beds).toBeDefined();
  expect(own.body.data.finance).toBeUndefined();
  expect(own.body.data.staff).toBeUndefined();
  expect((await api('get', `/dashboard/hostels/${H2.id}`, u.H)).status).toBe(403);
  const org = (await dash(u)).body.data;
  expect(org.beds.hostels.map((h) => h.id)).toEqual([H1.id]);
}, 60000);

test('tenant isolation: org B can neither open A’s hostel nor see its numbers', async () => {
  expect((await api('get', `/dashboard/hostels/${H1.id}`, B.owner.H)).status).toBe(404);
  const d = (await dash(B.owner)).body.data;
  expect(d.beds.hostels).toEqual([]);
});
