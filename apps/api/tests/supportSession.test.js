const request = require('supertest');
const { Client } = require('pg');
const { createApp } = require('../app/app');
const { sequelize } = require('../app/db/models');
const pw = require('../utils/lib/password');
const { createOrg, createAdmin, cleanup } = require('./fixtures');

const app = createApp();
const PASS = 'Correct-Horse-9';
let A;
let B;
let SA;
let SUP;
let saTok;
let supTok;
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
const P = (tok) => ({ Authorization: `Bearer ${tok}` });
beforeAll(async () => {
  A = await createOrg('OrgA');
  B = await createOrg('OrgB');
  SA = await createAdmin('super_admin');
  SUP = await createAdmin('support');
  saTok = await login(SA);
  supTok = await login(SUP);
  await request(app)
    .post('/api/v1/students')
    .set(B.owner.H)
    .send({ fullName: 'Only In B', gender: 'male', dob: '2004-01-01' })
    .expect(201);
}, 120000);
afterAll(async () => {
  await cleanup();
  await sequelize.close();
}, 90000);

test('only a super admin, can enter an organization', async () => {
  const enter = (tok, body) =>
    request(app).post(`/api/v1/platform/organizations/${A.id}/enter`).set(P(tok)).send(body);
  expect((await enter(supTok, { reason: 'Helping with set-up' })).status).toBe(403);
  // the reason is optional: a direct "mock login" needs no prompt
  expect((await enter(saTok, {})).status).toBe(200);
  expect(
    (
      await request(app)
        .post(`/api/v1/platform/organizations/${A.id}/enter`)
        .send({ reason: 'Helping with set-up' })
    ).status,
  ).toBe(401);
  expect(
    (
      await request(app)
        .post('/api/v1/platform/organizations/11111111-1111-4111-8111-111111111111/enter')
        .set(P(saTok))
        .send({ reason: 'Helping with set-up' })
    ).status,
  ).toBe(404);
});
test('a support session works inside the organization, is audited both sides, and cannot cross into another organization', async () => {
  const r = await request(app)
    .post(`/api/v1/platform/organizations/${A.id}/enter`)
    .set(P(saTok))
    .send({ reason: 'Customer asked us to fix their rooms' });
  expect(r.status).toBe(200);
  expect(r.body.data.organization.id).toBe(A.id);
  const H = P(r.body.data.accessToken);
  const me = await request(app).get('/api/v1/rbac/me').set(H);
  expect(me.body.data.isOwner).toBe(true);
  const br = await request(app)
    .post('/api/v1/organizations/branches')
    .set(H)
    .send({ code: 'SUP1', name: 'Created by support' });
  expect(br.status).toBe(201);
  // tenant audit trail names the real actor
  const c = new Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
  await c.connect();
  const { rows } = await c.query(
    "SELECT after AS diff FROM rbac_audit_logs WHERE organization_id=$1 AND entity='branch' ORDER BY created_at DESC LIMIT 1",
    [A.id],
  );
  const plat = await c.query(
    "SELECT detail FROM platform_audit_logs WHERE admin_id=$1 AND action='organization.enter' AND organization_id=$2 AND detail->>'reason' LIKE '%fix their rooms%'",
    [SA.id, A.id],
  );
  await c.end();
  expect(rows[0].diff.impersonatedBy).toBe(SA.id);
  expect(plat.rows[0].detail.reason).toMatch(/fix their rooms/);
  // isolation: B's data is invisible and unreachable from A's session
  const students = await request(app).get('/api/v1/students?limit=100').set(H);
  expect(students.body.data.rows.every((s) => s.full_name !== 'Only In B')).toBe(true);
  const bStudent = (await request(app).get('/api/v1/students').set(B.owner.H)).body.data.rows[0];
  expect((await request(app).get(`/api/v1/students/${bStudent.id}`).set(H)).status).toBe(404);
  // the token is not a platform token, the platform token is not a tenant token, and the support token cannot be refreshed
  expect((await request(app).get('/api/v1/platform/dashboard').set(H)).status).toBe(401);
  expect((await request(app).get('/api/v1/rbac/me').set(P(saTok))).status).toBe(401);
  expect([400, 401]).toContain(
    (await request(app).post('/api/v1/auth/refresh').send({ refreshToken: 'support-session' }))
      .status,
  );
}, 90000);

test('a support session skips role permissions and the subscription lock', async () => {
  const c = new Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
  await c.connect();
  await c.query(
    "UPDATE organization_subscriptions SET status='expired', current_period_end = now() - interval '30 days' WHERE organization_id=$1",
    [A.id],
  );
  await c.end();
  // the owner is locked out of normal work...
  expect((await request(app).get('/api/v1/students').set(A.owner.H)).status).toBe(402);
  // ...but a Super Admin support session is not, and holds every registered right
  const r = await request(app)
    .post(`/api/v1/platform/organizations/${A.id}/enter`)
    .set(P(saTok))
    .send({ reason: 'Checking an expired organization' });
  const H = P(r.body.data.accessToken);
  expect((await request(app).get('/api/v1/students').set(H)).status).toBe(200);
  const me = await request(app).get('/api/v1/rbac/me').set(H);
  expect(me.body.data.permissions.length).toBeGreaterThan(100);
}, 90000);
