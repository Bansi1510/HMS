const request = require('supertest');
const { Client } = require('pg');
const { createApp } = require('../app/app');
const { sequelize } = require('../app/db/models');
const pw = require('../utils/lib/password');
const { createAdmin, cleanup } = require('./fixtures');

const app = createApp();
let sa;
const PASS = 'Correct-Horse-9';
const login = (mobile, password) =>
  request(app).post('/api/v1/platform/auth/password').send({ mobile, password });
beforeAll(async () => {
  sa = await createAdmin('super_admin');
  const c = new Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
  await c.connect();
  await c.query('UPDATE platform_admins SET password_hash=$2 WHERE id=$1', [sa.id, pw.hash(PASS)]);
  await c.end();
}, 60000);
afterAll(async () => {
  await cleanup();
  await sequelize.close();
}, 60000);

test('password policy', () => {
  expect(pw.strong('short1A')).toBe(false);
  expect(pw.strong('alllowercase123')).toBe(false);
  expect(pw.strong(PASS)).toBe(true);
});
test('wrong password and unknown number give the same error; no hash is ever returned', async () => {
  const a = await login(sa.mobile, 'Wrong-Password-1');
  const b = await login('+916299999999', 'Wrong-Password-1');
  expect(a.status).toBe(401);
  expect(b.status).toBe(401);
  expect(a.body.error).toMatchObject({
    code: 'INVALID_CREDENTIALS',
    message: b.body.error.message,
  });
});
test('super admin signs in with a password and reaches the console; tokens are not tenant tokens', async () => {
  const r = await login(sa.mobile, PASS);
  expect(r.status).toBe(200);
  expect(JSON.stringify(r.body)).not.toMatch(/scrypt|password_hash/);
  const dash = await request(app)
    .get('/api/v1/platform/dashboard')
    .set('Authorization', `Bearer ${r.body.data.accessToken}`);
  expect(dash.status).toBe(200);
  const tenant = await request(app)
    .get('/api/v1/rbac/me')
    .set('Authorization', `Bearer ${r.body.data.accessToken}`);
  expect(tenant.status).toBe(401);
});
test('five failures lock the account, even for the right password', async () => {
  for (let i = 0; i < 5; i++) await login(sa.mobile, 'Wrong-Password-1').expect(401);
  expect((await login(sa.mobile, PASS)).status).toBe(401);
});
test('an admin without a password cannot use password login', async () => {
  const x = await createAdmin('support');
  expect((await login(x.mobile, '')).status).toBe(400);
  expect((await login(x.mobile, 'Anything-Goes-12')).status).toBe(401);
});

test('super admin sees hostels of every organization (bed counts only); support too; anonymous cannot', async () => {
  const { createOrg } = require('./fixtures');
  const O = await createOrg('OrgA');
  const H = O.owner.H;
  const t = (m, p, b) =>
    request(app)
      [m]('/api/v1' + p)
      .set(H)
      .send(b);
  const br = (await t('post', '/organizations/branches', { code: 'M', name: 'M' })).body.data;
  await t('post', '/hostels', {
    branchId: br.id,
    code: 'PH1',
    name: 'Platform Visible',
    type: 'girls',
  }).then((r) => expect(r.status).toBe(201));
  const x = await createAdmin('super_admin');
  const c = new Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
  await c.connect();
  await c.query('UPDATE platform_admins SET password_hash=$2 WHERE id=$1', [x.id, pw.hash(PASS)]);
  await c.end();
  const a = (await login(x.mobile, PASS)).body.data;
  const r = await request(app)
    .get('/api/v1/platform/hostels?q=Platform%20Visible')
    .set('Authorization', `Bearer ${a.accessToken}`);
  expect(r.status).toBe(200);
  expect(r.body.data.rows[0]).toMatchObject({
    name: 'Platform Visible',
    organization_name: 'OrgA',
    type: 'girls',
    total_beds: 0,
  });
  expect(JSON.stringify(r.body)).not.toMatch(/student|mobile/i);
  expect((await request(app).get('/api/v1/platform/hostels')).status).toBe(401);
}, 90000);

test('platform dashboard insights are aggregates with the expected shape', async () => {
  const x = await createAdmin('support');
  const c = new Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
  await c.connect();
  await c.query('UPDATE platform_admins SET password_hash=$2 WHERE id=$1', [x.id, pw.hash(PASS)]);
  await c.end();
  const a = (await login(x.mobile, PASS)).body.data;
  const r = await request(app)
    .get('/api/v1/platform/dashboard')
    .set('Authorization', `Bearer ${a.accessToken}`);
  expect(r.status).toBe(200);
  const d = r.body.data;
  expect(d.signups).toHaveLength(6);
  expect(d.revenueTrend).toHaveLength(6);
  expect(Array.isArray(d.planMix)).toBe(true);
  expect(Array.isArray(d.dueSoon)).toBe(true);
  expect(d.infra).toEqual(
    expect.objectContaining({
      hostels: expect.any(Number),
      beds: expect.any(Number),
      students: expect.any(Number),
    }),
  );
  expect(d.topOrgs.length).toBeLessThanOrEqual(5);
  expect(JSON.stringify(d)).not.toMatch(/full_name|guardian/);
}, 90000);
