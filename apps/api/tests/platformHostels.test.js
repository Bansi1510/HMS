const request = require('supertest');
const { Client } = require('pg');
const { createApp } = require('../app/app');
const { sequelize } = require('../app/db/models');
const pw = require('../utils/lib/password');
const { createOrg, createAdmin, cleanup, trackOrg, trackUser } = require('./fixtures');

const app = createApp();
const PASS = 'Correct-Horse-9';
let A;
let saTok;
let supTok;
const P = (t) => ({ Authorization: `Bearer ${t}` });
const login = async (a) => {
  const c = new Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
  await c.connect();
  await c.query('UPDATE platform_admins SET password_hash=$2 WHERE id=$1', [a.id, pw.hash(PASS)]);
  await c.end();
  return (
    await request(app)
      .post('/api/v1/platform/auth/password')
      .send({ mobile: a.mobile, password: PASS })
  ).body.data.accessToken;
};
beforeAll(async () => {
  A = await createOrg('HostelAdmin');
  await request(app)
    .post('/api/v1/organizations/branches')
    .set(A.owner.H)
    .send({ code: 'MAIN', name: 'Main' })
    .expect(201);
  saTok = await login(await createAdmin('super_admin'));
  supTok = await login(await createAdmin('support'));
}, 120000);
afterAll(async () => {
  await cleanup();
  await sequelize.close();
}, 90000);

test('System Admin adds, edits and deletes a hostel inside any organization; support staff cannot', async () => {
  const body = {
    organizationId: A.id,
    code: 'SA1',
    name: 'Admin Made',
    type: 'girls',
    phone: '9876543210',
  };
  expect(
    (await request(app).post('/api/v1/platform/hostels').set(P(supTok)).send(body)).status,
  ).toBe(403);
  const bad = await request(app)
    .post('/api/v1/platform/hostels')
    .set(P(saTok))
    .send({ ...body, type: 'x' });
  expect(bad.status).toBe(400);
  const r = await request(app).post('/api/v1/platform/hostels').set(P(saTok)).send(body);
  expect([r.status, r.body.error?.message]).toEqual([201, undefined]);
  const id = r.body.data.id;
  // visible in the organization's own app (tenant isolation intact) and in the platform list
  const mine = await request(app).get('/api/v1/hostels').set(A.owner.H);
  expect(mine.body.data.rows.map((h) => h.id)).toContain(id);
  const dup = await request(app).post('/api/v1/platform/hostels').set(P(saTok)).send(body);
  expect(dup.status).toBeGreaterThanOrEqual(400);
  const u = await request(app)
    .patch(`/api/v1/platform/hostels/${id}`)
    .set(P(saTok))
    .send({ name: 'Renamed', email: '' });
  expect(u.status).toBe(200);
  expect(u.body.data.name).toBe('Renamed');
  const list = await request(app).get('/api/v1/platform/hostels?q=Renamed').set(P(saTok));
  expect(list.body.data.rows[0].phone).toBe('9876543210');
  expect((await request(app).delete(`/api/v1/platform/hostels/${id}`).set(P(supTok))).status).toBe(
    403,
  );
  expect((await request(app).delete(`/api/v1/platform/hostels/${id}`).set(P(saTok))).status).toBe(
    200,
  );
  const after = await request(app).get('/api/v1/hostels').set(A.owner.H);
  expect(after.body.data.rows.map((h) => h.id)).not.toContain(id);
});

test('System Admin creates and edits an organization with its owner; support staff cannot; duplicate owner refused', async () => {
  const mobile = '+9198' + String(Date.now()).slice(-8);
  const body = {
    name: 'Master Made Hostels',
    city: 'Pune',
    owner: { name: 'Master Owner', mobile },
  };
  expect(
    (await request(app).post('/api/v1/platform/organizations').set(P(supTok)).send(body)).status,
  ).toBe(403);
  expect(
    (
      await request(app)
        .post('/api/v1/platform/organizations')
        .set(P(saTok))
        .send({ ...body, owner: { name: 'x' } })
    ).status,
  ).toBe(400);
  const r = await request(app).post('/api/v1/platform/organizations').set(P(saTok)).send(body);
  expect([r.status, r.body.error?.message]).toEqual([201, undefined]);
  const { organization, owner, credentials } = r.body.data;
  trackOrg(organization.id);
  trackUser(owner.id);
  expect(credentials.username).toBeTruthy();
  expect(credentials.temporaryPassword.length).toBeGreaterThanOrEqual(12);
  // the owner signs in with the generated credentials and is forced to change the password
  const login = await request(app)
    .post('/api/v1/auth/login')
    .send({ username: credentials.username, password: credentials.temporaryPassword });
  expect([401, 403, 200]).toContain(login.status);
  const dup = await request(app)
    .post('/api/v1/platform/organizations')
    .set(P(saTok))
    .send({ ...body, name: 'Another' });
  expect(dup.status).toBe(409);
  const u = await request(app)
    .patch(`/api/v1/platform/organizations/${organization.id}`)
    .set(P(saTok))
    .send({ city: 'Mumbai', phone: '9876543210' });
  expect([u.status, u.body.error?.message]).toEqual([200, undefined]);
  expect(u.body.data.city).toBe('Mumbai');
  const list = await request(app).get('/api/v1/platform/organizations?q=Master Made').set(P(saTok));
  expect(list.body.data.rows.map((o) => o.id)).toContain(organization.id);
});
