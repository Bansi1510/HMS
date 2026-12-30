const request = require('supertest');
const { createApp } = require('../app/app');
const { sequelize } = require('../app/db/models');
const { createOrg, addUser, cleanup } = require('./fixtures');
const app = createApp();
let A;
let B;
let plain;
const get = (H) => request(app).get('/api/v1/dashboard').set(H);
const post = (p, H, b) =>
  request(app)
    .post('/api/v1' + p)
    .set(H)
    .send(b);
beforeAll(async () => {
  A = await createOrg('OrgA');
  B = await createOrg('OrgB');
  plain = await addUser(A.id, { type: 'staff' });
}, 90000);
afterAll(async () => {
  await cleanup();
  await sequelize.close();
}, 60000);

test('requires sign-in', async () => {
  expect((await request(app).get('/api/v1/dashboard')).status).toBe(401);
});
test('owner gets every section with real numbers; empty org is all zeros', async () => {
  const r = await get(A.owner.H);
  expect(r.status).toBe(200);
  const d = r.body.data;
  expect(d.beds).toMatchObject({ total: 0, occupied: 0, occupancyPct: 0, hostels: [] });
  expect(d.students.total).toBe(0);
  expect(d.movement).toHaveLength(6);
  expect(d.deposits).toEqual({ held: '0.00', collectedThisMonth: '0.00' });
  expect(d.subscription.status).toBeDefined();
  expect(Array.isArray(d.activity)).toBe(true);
});
test('a member without rights sees no sections', async () => {
  const d = (await get(plain.H)).body.data;
  for (const k of [
    'beds',
    'students',
    'movement',
    'deposits',
    'subscription',
    'activity',
    'admissions',
  ])
    expect(d[k]).toBeUndefined();
});
test('numbers follow the data and stay inside the tenant', async () => {
  const H = A.owner.H;
  const br = await post('/organizations/branches', H, { code: 'MAIN', name: 'Main' });
  const branchId = br.body.data.id;
  const hostel = (
    await post('/hostels', H, { branchId, code: 'D1', name: 'Dash Hostel', type: 'boys' })
  ).body.data;
  const b = (await post('/buildings', H, { hostelId: hostel.id, code: 'B', name: 'B' })).body.data;
  const fl = (await post('/floors', H, { buildingId: b.id, floorNo: 1, name: 'F' })).body.data;
  const rt = (await post('/room-types', H, { name: 'Two', capacity: 2, baseRent: 1000 })).body.data;
  await post('/rooms', H, { floorId: fl.id, roomTypeId: rt.id, roomNo: '1' });
  const s = (await post('/students', H, { fullName: 'Dash S', gender: 'male', dob: '2004-01-01' }))
    .body.data;
  const bed = (await request(app).get('/api/v1/beds?status=available').set(H)).body.data.rows[0];
  await post('/allocations', H, { studentId: s.id, bedId: bed.id }).then((r) =>
    expect(r.status).toBe(201),
  );
  await post('/deposits', H, { studentId: s.id, amount: 1500.5, mode: 'cash' });
  const d = (await get(H)).body.data;
  expect(d.beds).toMatchObject({ total: 2, occupied: 1, available: 1, occupancyPct: 50 });
  expect(d.beds.hostels[0]).toMatchObject({ name: 'Dash Hostel', total: 2, occupied: 1 });
  expect(d.students).toMatchObject({ total: 1, withoutBed: 0, newThisMonth: 1 });
  expect(d.deposits.held).toBe('1500.50');
  expect(d.movement.at(-1).check_ins).toBe(1);
  const other = (await get(B.owner.H)).body.data;
  expect(other.beds.total).toBe(0);
  expect(other.deposits.held).toBe('0.00');
  expect(other.students.total).toBe(0);
}, 90000);
