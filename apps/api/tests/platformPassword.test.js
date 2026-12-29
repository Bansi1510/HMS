const request = require('supertest');
const { Client } = require('pg');
const { createApp } = require('../src/app');
const { sequelize } = require('../src/db/models');
const pw = require('../src/utils/password');
const { createAdmin, cleanup } = require('./fixtures');

const app = createApp(); let sa; const PASS = 'Correct-Horse-9';
const login = (mobile, password) => request(app).post('/api/v1/platform/auth/password').send({ mobile, password });
beforeAll(async () => {
  sa = await createAdmin('super_admin');
  const c = new Client({ connectionString: process.env.MIGRATION_DATABASE_URL }); await c.connect();
  await c.query('UPDATE platform_admins SET password_hash=$2 WHERE id=$1', [sa.id, pw.hash(PASS)]); await c.end();
}, 60000);
afterAll(async () => { await cleanup(); await sequelize.close(); }, 60000);

test('password policy', () => { expect(pw.strong('short1A')).toBe(false); expect(pw.strong('alllowercase123')).toBe(false); expect(pw.strong(PASS)).toBe(true); });
test('wrong password and unknown number give the same error; no hash is ever returned', async () => {
  const a = await login(sa.mobile, 'Wrong-Password-1'); const b = await login('+916299999999', 'Wrong-Password-1');
  expect(a.status).toBe(401); expect(b.status).toBe(401); expect(a.body.error).toMatchObject({ code: 'INVALID_CREDENTIALS', message: b.body.error.message });
});
test('super admin signs in with a password and reaches the console; tokens are not tenant tokens', async () => {
  const r = await login(sa.mobile, PASS); expect(r.status).toBe(200);
  expect(JSON.stringify(r.body)).not.toMatch(/scrypt|password_hash/);
  const dash = await request(app).get('/api/v1/platform/dashboard').set('Authorization', `Bearer ${r.body.data.accessToken}`); expect(dash.status).toBe(200);
  const tenant = await request(app).get('/api/v1/rbac/me').set('Authorization', `Bearer ${r.body.data.accessToken}`); expect(tenant.status).toBe(401);
});
test('five failures lock the account, even for the right password', async () => {
  for (let i = 0; i < 5; i++) await login(sa.mobile, 'Wrong-Password-1').expect(401);
  expect((await login(sa.mobile, PASS)).status).toBe(401);
});
test('an admin without a password cannot use password login', async () => {
  const x = await createAdmin('support'); expect((await login(x.mobile, '')).status).toBe(400); expect((await login(x.mobile, 'Anything-Goes-12')).status).toBe(401);
});
