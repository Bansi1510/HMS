const request = require('supertest');
const { Client } = require('pg');
const { createApp } = require('../app/app');
const { sequelize, User } = require('../app/db/models');
const { outbox } = require('../app/helpers/sms');
const pw = require('../utils/lib/password');
const { createOrg, createAdmin, cleanup } = require('./fixtures');

const app = createApp();
const OWN = 'My-Own-Pass-2026';
const mobile = '+9171' + String(Math.floor(Math.random() * 1e8)).padStart(8, '0');
let cred;
let tokens;
let A;
let SA;
let saTok;
const api = (m, p) => request(app)[m](`/api/v1${p}`);
const auth = (t) => ({ Authorization: `Bearer ${t}` });

afterAll(async () => {
  await sequelize.query('DELETE FROM otp_requests WHERE mobile=:m', {
    replacements: { m: mobile },
  });
  await sequelize.query('DELETE FROM login_history WHERE mobile_masked = :mm', {
    replacements: { mm: mobile.slice(0, -4).replace(/\d/g, '*') + mobile.slice(-4) },
  });
  await sequelize.query('DELETE FROM users WHERE mobile=:m', { replacements: { m: mobile } });
  await cleanup();
  await sequelize.close();
}, 90000);

test('OTP sign-in generates a username + one-time system password and forces a change', async () => {
  await api('post', '/auth/otp/request').send({ mobile }).expect(200);
  const otp = [...outbox]
    .reverse()
    .find((o) => o.mobile === mobile)
    .text.slice(0, 6);
  const r = await api('post', '/auth/otp/verify').send({
    mobile,
    otp,
    device: { id: 'd1', name: 'T', platform: 'web' },
  });
  expect(r.status).toBe(200);
  expect(r.body.data.mustChangePassword).toBe(true);
  cred = r.body.data.credentials;
  tokens = r.body.data;
  expect(cred.username).toMatch(/^[a-z0-9]+$/);
  expect(cred.temporaryPassword).toHaveLength(12);
  const u = await User.findOne({ where: { mobile } });
  expect(u.passwordHash).not.toContain(cred.temporaryPassword); // stored hashed only
});

test('tenant APIs and password login are refused until the system password is changed', async () => {
  const t = await api('get', '/rbac/me').set(auth(tokens.accessToken));
  expect(t.status).toBe(403);
  expect(t.body.error.code).toBe('PASSWORD_CHANGE_REQUIRED');
  const l = await api('post', '/auth/password/login').send({
    username: cred.username,
    password: cred.temporaryPassword,
  });
  expect(l.status).toBe(403);
  expect(l.body.error.code).toBe('PASSWORD_CHANGE_REQUIRED');
});

test('weak, same-as-current passwords are rejected; a strong one is accepted', async () => {
  const H = auth(tokens.accessToken);
  const body = (n) => ({ currentPassword: cred.temporaryPassword, newPassword: n });
  expect((await api('post', '/auth/password/change').set(H).send(body('short'))).status).toBe(400);
  expect(
    (await api('post', '/auth/password/change').set(H).send(body(cred.temporaryPassword))).status,
  ).toBeGreaterThanOrEqual(400);
  await api('post', '/auth/password/change').set(H).send(body(OWN)).expect(200);
});

test('username + own password signs in; wrong password fails; 5 failures lock the account', async () => {
  const ok = await api('post', '/auth/password/login').send({
    username: cred.username.toUpperCase(),
    password: OWN,
  });
  expect(ok.status).toBe(200);
  expect(ok.body.data.accessToken).toBeTruthy();
  const old = await api('post', '/auth/password/login').send({
    username: cred.username,
    password: cred.temporaryPassword,
  });
  expect(old.status).toBe(401);
  for (let i = 0; i < 5; i++)
    await api('post', '/auth/password/login').send({
      username: cred.username,
      password: 'Wrong-Pass-1234',
    });
  const locked = await api('post', '/auth/password/login').send({
    username: cred.username,
    password: OWN,
  });
  expect(locked.status).toBeGreaterThanOrEqual(401);
  expect(locked.body.data?.accessToken).toBeUndefined();
});

test('system admin: username login, member list, direct mock login, login as a chosen user, no password change while impersonating', async () => {
  A = await createOrg('CredOrg');
  SA = await createAdmin('super_admin');
  const username = 'sa' + String(Date.now()).slice(-8);
  const c = new Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
  await c.connect();
  await c.query('UPDATE platform_admins SET username=$2, password_hash=$3 WHERE id=$1', [
    SA.id,
    username,
    pw.hash('Super-Secret-2026'),
  ]);
  await c.end();
  const l = await api('post', '/platform/auth/password').send({
    username,
    password: 'Super-Secret-2026',
  });
  expect(l.status).toBe(200);
  saTok = l.body.data.accessToken;
  expect(
    (await api('post', '/platform/auth/password').send({ username, password: 'nope-nope-nope' }))
      .status,
  ).toBe(401);

  const m = await api('get', `/platform/organizations/${A.id}/members`).set(auth(saTok));
  expect(m.status).toBe(200);
  expect(m.body.data.length).toBeGreaterThan(0);
  expect(JSON.stringify(m.body)).not.toMatch(/password/i);

  const direct = await api('post', `/platform/organizations/${A.id}/enter`)
    .set(auth(saTok))
    .send({});
  expect(direct.status).toBe(200);
  const me = await api('get', '/rbac/me').set(auth(direct.body.data.accessToken));
  expect(me.status).toBe(200);
  expect(me.body.data.isOwner).toBe(true);

  const asUser = await api('post', `/platform/organizations/${A.id}/enter`)
    .set(auth(saTok))
    .send({ userId: m.body.data[0].user_id });
  expect(asUser.status).toBe(200);
  const chg = await api('post', '/auth/password/change')
    .set(auth(asUser.body.data.accessToken))
    .send({ currentPassword: 'x', newPassword: 'Hijack-Pass-2026' });
  expect(chg.status).toBeGreaterThanOrEqual(400);
});
