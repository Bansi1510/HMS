const request = require('supertest');
const crypto = require('crypto');
const { createApp } = require('../app/app');
const { sequelize, Organization, OrganizationMember, User } = require('../app/db/models');
const { outbox } = require('../app/helpers/sms');
const { applyContext } = require('../app/db/tenant');

const app = createApp();
const rnd = () => '+9170' + String(Math.floor(Math.random() * 1e8)).padStart(8, '0');
const mobiles = [];
const newMobile = () => {
  const m = rnd();
  mobiles.push(m);
  return m;
};
const lastOtp = (mobile) =>
  [...outbox]
    .reverse()
    .find((o) => o.mobile === mobile)
    .text.slice(0, 6);
const clearCooldown = (mobile) =>
  sequelize.query(
    "UPDATE otp_requests SET created_at = created_at - interval '2 minutes' WHERE mobile=:mobile",
    { replacements: { mobile } },
  );

async function login(mobile, device = { id: 'd1', name: 'Test', platform: 'web' }) {
  await request(app).post('/api/v1/auth/otp/request').send({ mobile }).expect(200);
  const r = await request(app)
    .post('/api/v1/auth/otp/verify')
    .send({ mobile, otp: lastOtp(mobile), device });
  return r;
}
afterAll(async () => {
  for (const m of mobiles) {
    await sequelize.query('DELETE FROM otp_requests WHERE mobile=:m', { replacements: { m } });
    await sequelize.query('DELETE FROM login_history WHERE mobile_masked = :mm', {
      replacements: { mm: m.slice(0, -4).replace(/\d/g, '*') + m.slice(-4) },
    });
    await sequelize.query('DELETE FROM users WHERE mobile=:m', { replacements: { m } });
  }
  await sequelize.close();
});

test('request + verify OTP issues tokens; OTP never stored in plain text', async () => {
  const m = newMobile();
  const r = await login(m);
  expect(r.status).toBe(200);
  expect(r.body.data.accessToken).toBeTruthy();
  expect(r.body.data.refreshToken).toBeTruthy();
  const [[row]] = await sequelize.query('SELECT otp_hash FROM otp_requests WHERE mobile=:m', {
    replacements: { m },
  });
  expect(row.otp_hash).toMatch(/^[0-9a-f]{64}$/);
  const [[s]] = await sequelize.query(
    'SELECT refresh_hash FROM user_sessions WHERE user_id=(select id from users where mobile=:m)',
    { replacements: { m } },
  );
  expect(s.refresh_hash).not.toBe(r.body.data.refreshToken);
  const me = await request(app)
    .get('/api/v1/auth/me')
    .set('Authorization', 'Bearer ' + r.body.data.accessToken);
  expect(me.status).toBe(200);
});

test('invalid mobile -> 400', async () => {
  await request(app).post('/api/v1/auth/otp/request').send({ mobile: '123' }).expect(400);
});

test('resend cooldown enforced', async () => {
  const m = newMobile();
  await request(app).post('/api/v1/auth/otp/request').send({ mobile: m }).expect(200);
  const r = await request(app).post('/api/v1/auth/otp/request').send({ mobile: m });
  expect(r.status).toBe(429);
  expect(r.body.error.code).toBe('OTP_COOLDOWN');
});

test('hourly cap per mobile', async () => {
  const m = newMobile();
  for (let i = 0; i < 5; i++) {
    await request(app).post('/api/v1/auth/otp/request').send({ mobile: m }).expect(200);
    await clearCooldown(m);
  }
  const r = await request(app).post('/api/v1/auth/otp/request').send({ mobile: m });
  expect(r.status).toBe(429);
  expect(r.body.error.code).toBe('OTP_RATE_LIMIT');
});

test('wrong OTP: counted, locks after max attempts, correct OTP then rejected', async () => {
  const m = newMobile();
  await request(app).post('/api/v1/auth/otp/request').send({ mobile: m }).expect(200);
  const good = lastOtp(m);
  const bad = good === '000000' ? '111111' : '000000';
  for (let i = 0; i < 5; i++)
    await request(app).post('/api/v1/auth/otp/verify').send({ mobile: m, otp: bad }).expect(401);
  const locked = await request(app).post('/api/v1/auth/otp/verify').send({ mobile: m, otp: good });
  expect(locked.status).toBe(429);
  expect(locked.body.error.code).toBe('OTP_LOCKED');
});

test('OTP is single-use and expires', async () => {
  const m = newMobile();
  await request(app).post('/api/v1/auth/otp/request').send({ mobile: m }).expect(200);
  const otp = lastOtp(m);
  await request(app).post('/api/v1/auth/otp/verify').send({ mobile: m, otp }).expect(200);
  await request(app).post('/api/v1/auth/otp/verify').send({ mobile: m, otp }).expect(401);
  await clearCooldown(m);
  await request(app).post('/api/v1/auth/otp/request').send({ mobile: m }).expect(200);
  await sequelize.query(
    "UPDATE otp_requests SET expires_at = now() - interval '1 minute' WHERE mobile=:m AND consumed_at IS NULL",
    { replacements: { m } },
  );
  await request(app)
    .post('/api/v1/auth/otp/verify')
    .send({ mobile: m, otp: lastOtp(m) })
    .expect(401);
});

test('new OTP invalidates the previous one', async () => {
  const m = newMobile();
  await request(app).post('/api/v1/auth/otp/request').send({ mobile: m }).expect(200);
  const first = lastOtp(m);
  await clearCooldown(m);
  await request(app).post('/api/v1/auth/otp/request').send({ mobile: m }).expect(200);
  const second = lastOtp(m);
  if (first !== second)
    await request(app).post('/api/v1/auth/otp/verify').send({ mobile: m, otp: first }).expect(401);
});

test('refresh rotates; reuse of old token revokes session', async () => {
  const m = newMobile();
  const l = (await login(m)).body.data;
  const r1 = await request(app).post('/api/v1/auth/refresh').send({ refreshToken: l.refreshToken });
  expect(r1.status).toBe(200);
  expect(r1.body.data.refreshToken).not.toBe(l.refreshToken);
  // replay the old token => reuse detected
  await request(app)
    .post('/api/v1/auth/refresh')
    .send({ refreshToken: l.refreshToken })
    .expect(401);
  // the legit new token is now dead too (family revoked), and so is the access token
  await request(app)
    .post('/api/v1/auth/refresh')
    .send({ refreshToken: r1.body.data.refreshToken })
    .expect(401);
  await request(app)
    .get('/api/v1/auth/me')
    .set('Authorization', 'Bearer ' + r1.body.data.accessToken)
    .expect(401);
});

test('logout kills the session immediately; logout-all kills every device', async () => {
  const m = newMobile();
  const a = (await login(m, { id: 'a', name: 'A' })).body.data;
  await clearCooldown(m);
  const b = (await login(m, { id: 'b', name: 'B' })).body.data;
  const H = (t) => ({ Authorization: 'Bearer ' + t });
  const sess = await request(app).get('/api/v1/auth/sessions').set(H(a.accessToken));
  expect(sess.body.data.length).toBe(2);
  await request(app).post('/api/v1/auth/logout').set(H(a.accessToken)).expect(200);
  await request(app).get('/api/v1/auth/me').set(H(a.accessToken)).expect(401);
  await request(app).get('/api/v1/auth/me').set(H(b.accessToken)).expect(200);
  await request(app).post('/api/v1/auth/logout-all').set(H(b.accessToken)).expect(200);
  await request(app).get('/api/v1/auth/me').set(H(b.accessToken)).expect(401);
});

test('login history records attempts; tampered/missing tokens rejected', async () => {
  const m = newMobile();
  const l = (await login(m)).body.data;
  const h = await request(app)
    .get('/api/v1/auth/login-history')
    .set('Authorization', 'Bearer ' + l.accessToken);
  expect(h.body.data.some((e) => e.event === 'login' && e.success)).toBe(true);
  await request(app).get('/api/v1/auth/me').expect(401);
  await request(app)
    .get('/api/v1/auth/me')
    .set('Authorization', 'Bearer ' + l.accessToken.slice(0, -3) + 'abc')
    .expect(401);
});

test('organization switching requires real membership and yields fresh token', async () => {
  const m = newMobile();
  const l = (await login(m)).body.data;
  const orgId = crypto.randomUUID();
  const otherOrg = crypto.randomUUID();
  // committed fixtures (cleaned below) — org + membership for the user, and an org the user doesn't belong to
  await sequelize.transaction(async (t) => {
    await applyContext(t, { organizationId: orgId });
    await Organization.create(
      {
        id: orgId,
        name: 'T',
        slug: 't-' + orgId.slice(0, 8),
        status: 'active',
        ownerUserId: l.user.id,
      },
      { transaction: t },
    );
    await OrganizationMember.create(
      { organizationId: orgId, userId: l.user.id, memberType: 'owner' },
      { transaction: t },
    );
  });
  await sequelize.transaction(async (t) => {
    await applyContext(t, { organizationId: otherOrg });
    await Organization.create(
      { id: otherOrg, name: 'O', slug: 'o-' + otherOrg.slice(0, 8), status: 'active' },
      { transaction: t },
    );
  });
  try {
    const H = { Authorization: 'Bearer ' + l.accessToken };
    await request(app)
      .post('/api/v1/auth/switch-organization')
      .set(H)
      .send({ organizationId: otherOrg })
      .expect(403);
    const ok = await request(app)
      .post('/api/v1/auth/switch-organization')
      .set(H)
      .send({ organizationId: orgId });
    expect(ok.status).toBe(200);
    expect(ok.body.data.activeOrganizationId).toBe(orgId);
    expect(JSON.parse(Buffer.from(ok.body.data.accessToken.split('.')[1], 'base64url')).oid).toBe(
      orgId,
    );
  } finally {
    await sequelize.query('DELETE FROM user_sessions WHERE user_id=:u', {
      replacements: { u: l.user.id },
    });
    for (const [id, del] of [
      [orgId, true],
      [otherOrg, true],
    ]) {
      await sequelize.transaction(async (t) => {
        await applyContext(t, { organizationId: id });
        await sequelize.query('DELETE FROM organization_members WHERE organization_id=:id', {
          replacements: { id },
          transaction: t,
        });
        await sequelize.query('DELETE FROM organizations WHERE id=:id', {
          replacements: { id },
          transaction: t,
        });
      });
      void del;
    }
  }
});
