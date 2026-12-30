const request = require('supertest');
const { createApp } = require('../app/app');
const { sequelize } = require('../app/db/models');
const { platformDb } = require('../app/db/platform');
const { outbox } = require('../app/helpers/sms');
const { createOrg, addUser, cleanup, createAdmin } = require('./fixtures');

const app = createApp();
const P = (m, p, H = {}, body) => {
  const r = request(app)
    [m]('/api/v1/platform' + p)
    .set(H);
  return body ? r.send(body) : r;
};
const lastOtp = (mobile) =>
  [...outbox]
    .reverse()
    .find((o) => o.mobile === mobile)
    ?.text.slice(0, 6);
const clearCooldown = (mobile) =>
  sequelize.query('DELETE FROM otp_requests WHERE mobile=:mobile', { replacements: { mobile } }); // test-only: bypass the hourly cap
async function loginAdmin(adm) {
  await clearCooldown(adm.mobile);
  await P('post', '/auth/otp/request', {}, { mobile: adm.mobile }).expect(200);
  const r = await P(
    'post',
    '/auth/otp/verify',
    {},
    { mobile: adm.mobile, otp: lastOtp(adm.mobile) },
  );
  return {
    ...r.body.data,
    H: { Authorization: 'Bearer ' + r.body.data?.accessToken },
    status: r.status,
  };
}
let SA, SUP, A;
beforeAll(async () => {
  SA = await createAdmin('super_admin');
  SUP = await createAdmin('support');
  A = await createOrg('PlatOrg');
}, 60000);
afterAll(async () => {
  for (const a of [SA, SUP])
    await sequelize.query('DELETE FROM otp_requests WHERE mobile=:m', {
      replacements: { m: a.mobile },
    });
  await cleanup();
  await platformDb.close();
  await sequelize.close();
}, 60000);

test('platform login works for admins; unknown numbers get an identical response and no SMS', async () => {
  const before = outbox.length;
  const r = await P('post', '/auth/otp/request', {}, { mobile: '+919100000000' });
  expect(r.status).toBe(200);
  expect(outbox.length).toBe(before);
  await P('post', '/auth/otp/verify', {}, { mobile: '+919100000000', otp: '123456' }).expect(401);
  const s = await loginAdmin(SA);
  expect(s.status).toBe(200);
  const me = await P('get', '/me', s.H);
  expect(me.body.data.role).toBe('super_admin');
});

test('realms are isolated: tenant token fails on /platform, platform token fails on tenant routes', async () => {
  const s = await loginAdmin(SA);
  await P('get', '/dashboard', A.owner.H).expect(401);
  await request(app).get('/api/v1/rbac/me').set(s.H).expect(401);
  await request(app).get('/api/v1/auth/me').set(s.H).expect(401);
  await P('get', '/dashboard').expect(401);
});

test('tenant runtime role cannot touch platform tables; platform role cannot write tenant data', async () => {
  await expect(sequelize.query('SELECT * FROM platform_admins')).rejects.toThrow(
    /permission denied/,
  );
  await expect(
    sequelize.query("INSERT INTO platform_audit_logs (action) VALUES ('x')"),
  ).rejects.toThrow(/permission denied/);
  await expect(platformDb.query('DELETE FROM organizations')).rejects.toThrow(/permission denied/);
  await expect(platformDb.query('UPDATE users SET name = name')).rejects.toThrow(
    /permission denied/,
  );
  await expect(platformDb.query("UPDATE organizations SET name = 'x'")).rejects.toThrow(
    /permission denied/,
  ); // only status
});

test('dashboard, organization list and detail (aggregates only, masked owner mobile, view is audited)', async () => {
  const s = await loginAdmin(SA);
  const d = await P('get', '/dashboard', s.H);
  expect(d.body.data.organizations.total).toBeGreaterThanOrEqual(1);
  const l = await P('get', '/organizations?q=PlatOrg', s.H);
  expect(l.body.data.rows.some((o) => o.id === A.id)).toBe(true);
  const det = await P('get', `/organizations/${A.id}`, s.H);
  expect(det.body.data.counts.members).toBeGreaterThanOrEqual(1);
  expect(det.body.data.ownerMobile).toMatch(/\*/);
  expect(JSON.stringify(det.body.data)).not.toMatch(/\+9160\d{4}[0-9]{4}(?!\d)(?<!\*)/);
  const audit = await P('get', `/audit-logs?organizationId=${A.id}`, s.H);
  expect(audit.body.data.some((x) => x.action === 'organization.view')).toBe(true);
  await P('get', '/organizations/not-a-uuid', s.H).expect(400);
});

test('suspend blocks the tenant immediately; activate restores; both audited with reason', async () => {
  const s = await loginAdmin(SA);
  await request(app).get('/api/v1/rbac/me').set(A.owner.H).expect(200);
  await P('post', `/organizations/${A.id}/suspend`, s.H, { reason: 'x' }).expect(400); // reason required
  await P('post', `/organizations/${A.id}/suspend`, s.H, { reason: 'Non-payment of dues' }).expect(
    200,
  );
  const blocked = await request(app).get('/api/v1/rbac/me').set(A.owner.H);
  expect(blocked.status).toBe(403);
  await P('post', `/organizations/${A.id}/suspend`, s.H, { reason: 'Again please' }).expect(422);
  await P('post', `/organizations/${A.id}/activate`, s.H, { reason: 'Dues cleared' }).expect(200);
  await request(app).get('/api/v1/rbac/me').set(A.owner.H).expect(200);
  const log = (await P('get', `/audit-logs?organizationId=${A.id}`, s.H)).body.data;
  const sus = log.find((x) => x.action === 'organization.suspend');
  expect(sus.detail.reason).toBe('Non-payment of dues');
});

test('support role is read-only: cannot suspend or read the audit log', async () => {
  const s = await loginAdmin(SUP);
  await P('get', '/dashboard', s.H).expect(200);
  await P('post', `/organizations/${A.id}/suspend`, s.H, { reason: 'trying it out' }).expect(403);
  await P('get', '/audit-logs', s.H).expect(403);
});

test('platform audit log is append-only', async () => {
  await expect(platformDb.query("UPDATE platform_audit_logs SET action='x'")).rejects.toThrow(
    /append-only|permission denied/,
  );
  await expect(platformDb.query('DELETE FROM platform_audit_logs')).rejects.toThrow(
    /append-only|permission denied/,
  );
});

test('refresh rotates; replaying an old token revokes the session; logout kills access', async () => {
  const s = await loginAdmin(SA);
  const r1 = await P('post', '/auth/refresh', {}, { refreshToken: s.refreshToken });
  expect(r1.status).toBe(200);
  await P('post', '/auth/refresh', {}, { refreshToken: s.refreshToken }).expect(401);
  await P('get', '/me', { Authorization: 'Bearer ' + r1.body.data.accessToken }).expect(401);
  const s2 = await loginAdmin(SA);
  await P('post', '/auth/logout', s2.H).expect(200);
  await P('get', '/me', s2.H).expect(401);
});

test('disabling an admin kills live sessions immediately; wrong OTP is rejected', async () => {
  const s = await loginAdmin(SUP);
  await P('get', '/me', s.H).expect(200);
  await platformDb.query("UPDATE platform_admins SET status='disabled' WHERE id=:id", {
    replacements: { id: SUP.id },
  });
  await P('get', '/me', s.H).expect(401);
  await clearCooldown(SA.mobile);
  await P('post', '/auth/otp/request', {}, { mobile: SA.mobile }).expect(200);
  const good = lastOtp(SA.mobile);
  await P(
    'post',
    '/auth/otp/verify',
    {},
    { mobile: SA.mobile, otp: good === '000000' ? '111111' : '000000' },
  ).expect(401);
});
