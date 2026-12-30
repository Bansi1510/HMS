const crypto = require('crypto');
const request = require('supertest');
const { createApp } = require('../app/app');
const config = require('../config');
const { sequelize } = require('../app/db/models');
const { platformDb } = require('../app/db/platform');
const { withTenant } = require('../app/db/tenant');
const { outbox } = require('../app/helpers/sms');
const razorpay = require('../app/helpers/razorpay');
const core = require('../app/routes_controller/billing/billing.core');
const payments = require('../app/routes_controller/billing/payments.platform');
const { priceInvoice, unusedCredit, paise } = require('../app/routes_controller/billing/money');
const { createOrg, addUser, setSubscription, cleanup, createAdmin } = require('./fixtures');

const app = createApp();
const T = (m, p, H, body) => {
  const r = request(app)
    [m]('/api/v1' + p)
    .set(H);
  return body ? r.send(body) : r;
};
const P = (m, p, H = {}, body) => {
  const r = request(app)
    [m]('/api/v1/platform' + p)
    .set(H);
  return body ? r.send(body) : r;
};
const SECRET = 'whsec_test_secret';
const sign = (raw) => crypto.createHmac('sha256', SECRET).update(raw).digest('hex');
const hook = (event, eventId, signature) => {
  const raw = JSON.stringify(event);
  return request(app)
    .post('/api/v1/webhooks/razorpay')
    .set('Content-Type', 'application/json')
    .set('X-Razorpay-Event-Id', eventId)
    .set('X-Razorpay-Signature', signature ?? sign(raw))
    .send(raw);
};
const captured = (orderId, amount, id, currency = 'INR') => ({
  event: 'payment.captured',
  payload: { payment: { entity: { id, order_id: orderId, amount, currency, status: 'captured' } } },
});
const lastOtp = (mobile) =>
  [...outbox]
    .reverse()
    .find((o) => o.mobile === mobile)
    ?.text.slice(0, 6);
async function loginAdmin(adm) {
  await sequelize.query('DELETE FROM otp_requests WHERE mobile=:mobile', {
    replacements: { mobile: adm.mobile },
  });
  await P('post', '/auth/otp/request', {}, { mobile: adm.mobile }).expect(200);
  const r = await P(
    'post',
    '/auth/otp/verify',
    {},
    { mobile: adm.mobile, otp: lastOtp(adm.mobile) },
  );
  return { Authorization: 'Bearer ' + r.body.data.accessToken };
}
const ROLLBACK = Symbol('rb');
/** Run platform-side work in a transaction that is always rolled back (lifecycle touches every subscription). */
const platformSandbox = async (fn) => {
  try {
    await platformDb.transaction(async (t) => {
      // Test-only raw helpers (fixtures/assertions); application code itself never uses raw SQL.
      const ex = core.executor(platformDb, t);
      ex.q = (sql, replacements = {}) =>
        platformDb.query(sql, { replacements, type: 'SELECT', transaction: t });
      ex.run = (sql, replacements = {}) => platformDb.query(sql, { replacements, transaction: t });
      await fn(ex);
      throw ROLLBACK;
    });
  } catch (e) {
    if (e !== ROLLBACK) throw e;
  }
};

let SA, SUP, saH, supH;
const saved = {};
const RUN = String(Date.now()).slice(-8);
let orderSeq = 0;
beforeAll(async () => {
  saved.rz = { ...config.razorpay };
  Object.assign(config.razorpay, {
    keyId: 'rzp_test_x',
    keySecret: 'secret',
    webhookSecret: SECRET,
  });
  jest.spyOn(razorpay, 'createOrder').mockImplementation(async ({ amountPaise, currency }) => ({
    id: `order_test${Date.now()}${++orderSeq}`,
    amount: amountPaise,
    currency,
  }));
  SA = await createAdmin('super_admin');
  SUP = await createAdmin('support');
  saH = await loginAdmin(SA);
  supH = await loginAdmin(SUP);
}, 90000);
afterAll(async () => {
  jest.restoreAllMocks();
  Object.assign(config.razorpay, saved.rz);
  for (const a of [SA, SUP])
    await sequelize.query('DELETE FROM otp_requests WHERE mobile=:m', {
      replacements: { m: a.mobile },
    });
  await cleanup();
  await platformDb.close();
  await sequelize.close();
}, 90000);

describe('money', () => {
  test('invoice pricing is exact decimal math (no float drift)', () => {
    expect(priceInvoice({ listPrice: '999.00', taxPercent: 18 })).toEqual({
      listPrice: '999.00',
      credit: '0.00',
      subtotal: '999.00',
      tax: '179.82',
      total: '1178.82',
    });
    expect(priceInvoice({ listPrice: '0.10', credit: '0.00', taxPercent: 18 }).tax).toBe('0.02'); // 0.018 -> half-up
    expect(priceInvoice({ listPrice: '100.00', credit: '250.00', taxPercent: 18 }).total).toBe(
      '0.00',
    ); // credit capped at list
    expect(paise('1178.82')).toBe(117882);
    expect(paise('19.99')).toBe(1999);
  });
  test('proration credits only whole unused days', () => {
    const start = new Date('2026-01-01T00:00:00Z');
    const end = new Date('2026-01-31T00:00:00Z');
    expect(
      unusedCredit({
        paidSubtotal: '3000.00',
        periodStart: start,
        periodEnd: end,
        now: new Date('2026-01-11T00:00:00Z'),
      }).toFixed(2),
    ).toBe('2000.00');
    expect(
      unusedCredit({
        paidSubtotal: '3000.00',
        periodStart: start,
        periodEnd: end,
        now: new Date('2026-03-01T00:00:00Z'),
      }).toFixed(2),
    ).toBe('0.00');
  });
});

describe('checkout + razorpay webhook', () => {
  let org;
  let invoice;
  let order;
  let payment;
  beforeAll(async () => {
    org = await createOrg('Smoke', { plan: 'standard', status: 'trialing' });
  }, 60000);

  test('checkout from a trial issues a "new" invoice; same checkout is idempotent', async () => {
    const r = await T('post', '/subscription/checkout', org.owner.H, {
      planCode: 'standard',
      billingCycle: 'monthly',
    });
    expect(r.status).toBe(201);
    invoice = r.body.data.invoice;
    expect(invoice.kind).toBe('new');
    expect(invoice.total).toBe('2948.82'); // 2499 + 18%
    const again = await T('post', '/subscription/checkout', org.owner.H, {
      planCode: 'standard',
      billingCycle: 'monthly',
    });
    expect(again.body.data.invoice.id).toBe(invoice.id);
    await T('post', '/subscription/checkout', org.owner.H, {
      planCode: 'nope',
      billingCycle: 'monthly',
    }).expect(404);
    await T('post', '/subscription/checkout', org.owner.H, {
      planCode: 'standard',
      billingCycle: 'weekly',
    }).expect(400);
  });
  test('order amount comes from the invoice, never the client', async () => {
    const bad = await T('post', `/subscription/invoices/${invoice.id}/pay/razorpay`, org.owner.H, {
      amount: 1,
    });
    expect(bad.status).toBe(201); // body is ignored
    expect(razorpay.createOrder).toHaveBeenLastCalledWith(
      expect.objectContaining({ amountPaise: 294882 }),
    );
    order = bad.body.data;
    payment = order.paymentId;
    expect(order.amount).toBe(294882);
  });
  test('webhook rejects a bad or missing signature and does not activate', async () => {
    const ev = captured(order.orderId, 294882, `pay_test_bad${RUN}`);
    await hook(ev, `test-evt-bad${RUN}`, 'deadbeef').expect(400);
    await hook(ev, `test-evt-none${RUN}`, '').expect(400);
    const cur = await T('get', '/subscription', org.owner.H);
    expect(cur.body.data.status).toBe('trialing');
  });
  test('amount mismatch is flagged and does NOT activate', async () => {
    await hook(
      captured(order.orderId, 100, `pay_test_short${RUN}`),
      `test-evt-mismatch${RUN}`,
    ).expect(200);
    const cur = await T('get', '/subscription', org.owner.H);
    expect(cur.body.data.status).toBe('trialing');
    const pays = await T('get', '/subscription/payments', org.owner.H);
    expect(pays.body.data.find((p) => p.id === payment).status).toBe('mismatch');
  });
  test('currency mismatch is flagged too', async () => {
    const o2 = await T('post', `/subscription/invoices/${invoice.id}/pay/razorpay`, org.owner.H);
    // existing 'mismatch' payment no longer 'created' -> a fresh order is created
    expect(o2.body.data.orderId).not.toBe(order.orderId);
    await hook(
      captured(o2.body.data.orderId, 294882, `pay_test_usd${RUN}`, 'USD'),
      `test-evt-usd${RUN}`,
    ).expect(200);
    expect((await T('get', '/subscription', org.owner.H)).body.data.status).toBe('trialing');
    order = (await T('post', `/subscription/invoices/${invoice.id}/pay/razorpay`, org.owner.H)).body
      .data;
  });
  test('valid signed capture activates the plan; replay is a no-op', async () => {
    const ev = captured(order.orderId, 294882, `pay_test_ok${RUN}`);
    const r = await hook(ev, `test-evt-ok${RUN}`);
    expect(r.status).toBe(200);
    expect(r.body.data.status).toBe('processed');
    const cur = (await T('get', '/subscription', org.owner.H)).body.data;
    expect(cur.status).toBe('active');
    expect(cur.plan.code).toBe('standard');
    const end1 = cur.currentPeriodEnd;
    const replay = await hook(ev, `test-evt-ok${RUN}`);
    expect(replay.body.data.duplicate).toBe(true);
    // same payment under a NEW event id must not extend the period twice either
    await hook(ev, `test-evt-ok-2${RUN}`).expect(200);
    expect((await T('get', '/subscription', org.owner.H)).body.data.currentPeriodEnd).toBe(end1);
    const inv = (await T('get', `/subscription/invoices/${invoice.id}`, org.owner.H)).body.data;
    expect(inv.status).toBe('paid');
    const hist = (await T('get', '/subscription/history', org.owner.H)).body.data.map(
      (h) => h.event,
    );
    expect(hist).toEqual(expect.arrayContaining(['invoice_issued', 'activated']));
    expect(hist.filter((e) => e === 'activated')).toHaveLength(1);
  });
  test('a paid invoice cannot be paid again', async () => {
    await T('post', `/subscription/invoices/${invoice.id}/pay/razorpay`, org.owner.H).expect(422);
  });

  test('upgrade is prorated with a credit and applies immediately after payment', async () => {
    const r = await T('post', '/subscription/checkout', org.owner.H, {
      planCode: 'premium',
      billingCycle: 'monthly',
    });
    const inv = r.body.data.invoice;
    expect(inv.kind).toBe('upgrade');
    expect(Number(inv.credit_amount)).toBeGreaterThan(0);
    expect(Number(inv.credit_amount)).toBeLessThanOrEqual(2499);
    expect(Number(inv.total)).toBeLessThan(4999 * 1.18);
    expect(Number(inv.total)).toBe(
      Number((((4999 - Number(inv.credit_amount)) * 118) / 100).toFixed(2)),
    );
  });
  test('downgrade is scheduled for period end and does not change the current plan', async () => {
    const r = await T('post', '/subscription/checkout', org.owner.H, {
      planCode: 'starter',
      billingCycle: 'monthly',
    });
    expect(r.status).toBe(201);
    expect(r.body.data.scheduled).toBe(true);
    const cur = (await T('get', '/subscription', org.owner.H)).body.data;
    expect(cur.plan.code).toBe('standard');
    expect(cur.pendingPlan.code).toBe('starter');
    await T('post', '/subscription/downgrade/clear', org.owner.H).expect(200);
    expect((await T('get', '/subscription', org.owner.H)).body.data.pendingPlan).toBeNull();
  });
  test('downgrade is blocked while usage exceeds the target plan (starter: 1 branch)', async () => {
    for (const c of ['SEC', 'THR'])
      await T('post', '/organizations/branches', org.owner.H, {
        name: 'Extra ' + c,
        code: c,
      }).expect(201);
    const r = await T('post', '/subscription/checkout', org.owner.H, {
      planCode: 'starter',
      billingCycle: 'monthly',
    });
    expect(r.status).toBe(422);
  });
  test('cancel at period end and resume', async () => {
    expect((await T('post', '/subscription/cancel', org.owner.H)).body.data.cancelAtPeriodEnd).toBe(
      true,
    );
    expect((await T('get', '/subscription', org.owner.H)).body.data.cancelAtPeriodEnd).toBe(true);
    await T('post', '/subscription/resume', org.owner.H).expect(200);
    await T('post', '/subscription/resume', org.owner.H).expect(422);
  });
});

describe('manual payments', () => {
  let a;
  let b;
  let invA;
  let reqA;
  const ref = 'UTR' + Date.now();
  beforeAll(async () => {
    a = await createOrg('OrgA', { plan: 'standard', status: 'trialing' });
    b = await createOrg('OrgB', { plan: 'standard', status: 'trialing' });
  }, 60000);
  const checkout = async (o) =>
    (
      await T('post', '/subscription/checkout', o.owner.H, {
        planCode: 'standard',
        billingCycle: 'monthly',
      })
    ).body.data.invoice;
  const body = (inv, extra = {}) => ({
    reference: ref,
    amount: Number(inv.total),
    paidOn: new Date().toISOString(),
    ...extra,
  });

  test('wrong amount and future date are rejected', async () => {
    invA = await checkout(a);
    await T(
      'post',
      `/subscription/invoices/${invA.id}/pay/manual`,
      a.owner.H,
      body(invA, { amount: 10 }),
    ).expect(422);
    await T(
      'post',
      `/subscription/invoices/${invA.id}/pay/manual`,
      a.owner.H,
      body(invA, { paidOn: new Date(Date.now() + 5 * 86400000).toISOString() }),
    ).expect(422);
  });
  test('submission is held as pending_verification and does not activate', async () => {
    const r = await T(
      'post',
      `/subscription/invoices/${invA.id}/pay/manual`,
      a.owner.H,
      body(invA),
    );
    expect(r.status).toBe(201);
    reqA = r.body.data.requestId;
    expect((await T('get', '/subscription', a.owner.H)).body.data.status).toBe('trialing');
    await T(
      'post',
      `/subscription/invoices/${invA.id}/pay/manual`,
      a.owner.H,
      body(invA, { reference: ref + 'X' }),
    ).expect(409); // already awaiting verification
  });
  test('the same transaction reference cannot be reused (even by another tenant)', async () => {
    const invB = await checkout(b);
    await T(
      'post',
      `/subscription/invoices/${invB.id}/pay/manual`,
      b.owner.H,
      body(invB, { reference: ref.toLowerCase() }),
    ).expect(409);
  });
  test("tenant users cannot see another tenant's invoices or requests", async () => {
    await T('get', `/subscription/invoices/${invA.id}`, b.owner.H).expect(404);
    expect(
      (await T('get', '/subscription/manual-requests', b.owner.H)).body.data.find(
        (x) => x.id === reqA,
      ),
    ).toBeUndefined();
  });
  test('support (read-only) admin cannot approve; super admin can; approval activates once', async () => {
    const list = await P('get', '/manual-payments', supH);
    expect(list.status).toBe(200);
    expect(list.body.data.some((x) => x.id === reqA)).toBe(true);
    await P('post', `/manual-payments/${reqA}/approve`, supH, {}).expect(403);
    await P('post', '/manual-payments/not-a-uuid/approve', saH, {}).expect(400);
    expect((await T('get', '/subscription', a.owner.H)).body.data.status).toBe('trialing');
    await P('post', `/manual-payments/${reqA}/approve`, saH, {
      note: 'matched in bank statement',
    }).expect(200);
    const cur = (await T('get', '/subscription', a.owner.H)).body.data;
    expect(cur.status).toBe('active');
    await P('post', `/manual-payments/${reqA}/approve`, saH, {}).expect(422); // already decided
    expect(
      (await T('get', '/subscription/manual-requests', a.owner.H)).body.data.find(
        (x) => x.id === reqA,
      ).status,
    ).toBe('approved');
    const audit = await P('get', `/audit-logs?organizationId=${a.id}`, saH);
    expect(
      audit.body.data.rows?.map?.((x) => x.action) ?? audit.body.data.map((x) => x.action),
    ).toContain('manual_payment.approve');
  });
  test('rejection needs a reason, leaves the invoice open, and frees the reference', async () => {
    const invB = await checkout(b);
    const r = await T(
      'post',
      `/subscription/invoices/${invB.id}/pay/manual`,
      b.owner.H,
      body(invB, { reference: 'UTRREJ' + Date.now() }),
    );
    const id = r.body.data.requestId;
    await P('post', `/manual-payments/${id}/reject`, saH, {}).expect(400);
    await P('post', `/manual-payments/${id}/reject`, saH, { note: 'no such transfer' }).expect(200);
    expect((await T('get', '/subscription', b.owner.H)).body.data.status).toBe('trialing');
    expect((await T('get', `/subscription/invoices/${invB.id}`, b.owner.H)).body.data.status).toBe(
      'issued',
    );
    const again = await T(
      'post',
      `/subscription/invoices/${invB.id}/pay/manual`,
      b.owner.H,
      body(invB, { reference: 'UTRREJ' + Date.now() + 'b' }),
    );
    expect(again.status).toBe(201);
  });
});

describe('gate: past_due is read-only, expired is locked down', () => {
  let pd;
  let ex;
  beforeAll(async () => {
    pd = await createOrg('OrgA', {
      plan: 'standard',
      status: 'active',
      periodEnd: new Date(Date.now() - 86400000),
    });
    ex = await createOrg('OrgB', {
      plan: 'standard',
      status: 'active',
      periodEnd: new Date(Date.now() - 20 * 86400000),
    });
  }, 60000);
  test('past_due: reads work, writes return 402', async () => {
    await T('get', '/organizations/branches', pd.owner.H).expect(200);
    const w = await T('post', '/organizations/branches', pd.owner.H, { name: 'X', code: 'XX' });
    expect(w.status).toBe(402);
    expect(w.body.error.code).toBe('SUBSCRIPTION_PAST_DUE');
    expect((await T('get', '/subscription', pd.owner.H)).body.data.status).toBe('past_due');
    expect(
      (
        await T('post', '/subscription/checkout', pd.owner.H, {
          planCode: 'standard',
          billingCycle: 'monthly',
        })
      ).status,
    ).toBe(201); // can still pay
  });
  test('expired: only the subscription area and /rbac/me stay reachable', async () => {
    const r = await T('get', '/organizations/branches', ex.owner.H);
    expect(r.status).toBe(402);
    expect(r.body.error.code).toBe('SUBSCRIPTION_EXPIRED');
    await T('get', '/rbac/roles', ex.owner.H).expect(402);
    await T('get', '/rbac/me', ex.owner.H).expect(200);
    await T('get', '/organizations/current', ex.owner.H).expect(402);
    expect((await T('get', '/subscription/organization', ex.owner.H)).body.data.id).toBe(ex.id);
    expect((await T('get', '/subscription', ex.owner.H)).body.data.status).toBe('expired');
  });
  test('paying an expired subscription starts a fresh period from now', async () => {
    const inv = (
      await T('post', '/subscription/checkout', ex.owner.H, {
        planCode: 'standard',
        billingCycle: 'monthly',
      })
    ).body.data.invoice;
    expect(inv.kind).toBe('new');
    const o = (await T('post', `/subscription/invoices/${inv.id}/pay/razorpay`, ex.owner.H)).body
      .data;
    await hook(
      captured(o.orderId, o.amount, `pay_test_renew${RUN}`),
      `test-evt-renew${RUN}`,
    ).expect(200);
    await T('get', '/organizations/branches', ex.owner.H).expect(200);
    expect((await T('get', '/subscription', ex.owner.H)).body.data.status).toBe('active');
  });
});

describe('plan limits and feature gating', () => {
  let s;
  let p;
  beforeAll(async () => {
    s = await createOrg('OrgA', { plan: 'starter', status: 'active' });
    p = await createOrg('OrgB', { plan: 'premium', status: 'active' });
  }, 60000);
  test('starter allows 1 branch only', async () => {
    const first = await T('get', '/organizations/branches', s.owner.H);
    const n = first.body.data.rows.length;
    const r = await T('post', '/organizations/branches', s.owner.H, {
      name: 'Another',
      code: 'ANO',
    });
    if (n >= 1) {
      expect(r.status).toBe(402);
      expect(r.body.error.code).toMatch(/LIMIT/);
    } else expect(r.status).toBe(201);
  });
  test('premium has unlimited branches', async () => {
    await T('post', '/organizations/branches', p.owner.H, { name: 'B2', code: 'B2' }).expect(201);
    await T('post', '/organizations/branches', p.owner.H, { name: 'B3', code: 'B3' }).expect(201);
  });
  test('optional module groups follow the plan (visible through the plan catalogue)', async () => {
    const groups = async (o, code) =>
      (await T('get', '/subscription/plans', o.owner.H)).body.data.find((x) => x.code === code)
        .groups;
    expect(await groups(s, 'starter')).not.toContain('mess');
    expect(await groups(s, 'standard')).toEqual(expect.arrayContaining(['mess', 'security']));
    expect(await groups(s, 'standard')).not.toContain('staff');
    expect(await groups(s, 'premium')).toEqual(
      expect.arrayContaining(['mess', 'staff', 'inventory']),
    );
    expect(await groups(s, 'starter')).toEqual(
      expect.arrayContaining(['administration', 'subscription']),
    );
  });
  test('allowed groups are computed from the plan flags (always-on groups cannot be switched off)', () => {
    const plans = require('../app/routes_controller/billing/plan.service');
    const g = plans.allowedGroups({
      limits: {},
      flags: { 'group.mess': false, 'group.staff': true },
    });
    expect(g.has('administration')).toBe(true);
    expect(g.has('mess')).toBe(false);
    expect(g.has('staff')).toBe(true);
  });
});

describe('tenant cannot touch money (grants + RLS)', () => {
  let a;
  let b;
  let inv;
  beforeAll(async () => {
    a = await createOrg('OrgA', { plan: 'standard', status: 'trialing' });
    b = await createOrg('OrgB', { plan: 'standard', status: 'trialing' });
    inv = (
      await T('post', '/subscription/checkout', a.owner.H, {
        planCode: 'standard',
        billingCycle: 'monthly',
      })
    ).body.data.invoice;
  }, 60000);
  const ctxOf = (o) => ({ organizationId: o.id, userId: o.owner.user.id });
  const q = (o, sql, replacements = {}) =>
    withTenant(ctxOf(o), (ctx) =>
      sequelize.query(sql, { replacements, transaction: ctx.transaction }),
    );
  test('cannot mark an invoice paid or void', async () => {
    await expect(
      q(a, "UPDATE subscription_invoices SET status='paid' WHERE id=:id", { id: inv.id }),
    ).rejects.toThrow();
    await expect(
      q(a, 'UPDATE subscription_invoices SET total=1 WHERE id=:id', { id: inv.id }),
    ).rejects.toThrow();
    await expect(
      q(a, 'DELETE FROM subscription_invoices WHERE id=:id', { id: inv.id }),
    ).rejects.toThrow();
  });
  test('cannot activate its own subscription or change its plan', async () => {
    await expect(
      q(
        a,
        "UPDATE organization_subscriptions SET status='active', current_period_end = now() + interval '5 years'",
      ),
    ).rejects.toThrow();
    await expect(
      q(
        a,
        "UPDATE organization_subscriptions SET plan_id = (SELECT id FROM plans WHERE code='premium')",
      ),
    ).rejects.toThrow();
  });
  test('cannot insert a payment that is already succeeded', async () => {
    await expect(
      q(
        a,
        "INSERT INTO subscription_payments (organization_id, invoice_id, method, amount, currency, status) VALUES (:o,:i,'manual',1,'INR','succeeded')",
        { o: a.id, i: inv.id },
      ),
    ).rejects.toThrow();
  });
  test('cannot write transactions, webhook events or change plans', async () => {
    await expect(
      q(
        a,
        "INSERT INTO webhook_events (provider, event_id, event_type, payload) VALUES ('razorpay','test-x','x','{}')",
      ),
    ).rejects.toThrow();
    await expect(q(a, 'UPDATE plans SET price_monthly = 1')).rejects.toThrow();
    await expect(
      q(
        a,
        "INSERT INTO payment_transactions (organization_id, gateway, type, amount, status) VALUES (:o,'manual','manual',1,'approved')",
        { o: a.id },
      ),
    ).rejects.toThrow();
    await expect(
      q(
        a,
        "INSERT INTO subscription_history (organization_id, subscription_id, event, actor_type) SELECT organization_id, id, 'activated', 'platform' FROM organization_subscriptions",
      ),
    ).rejects.toThrow();
  });
  test('RLS: another tenant sees none of these rows, even with a guessed id', async () => {
    const [rows] = await withTenant(ctxOf(b), (ctx) =>
      sequelize.query('SELECT id FROM subscription_invoices WHERE id=:id', {
        replacements: { id: inv.id },
        transaction: ctx.transaction,
      }),
    );
    expect(rows).toHaveLength(0);
    const [subs] = await withTenant(ctxOf(b), (ctx) =>
      sequelize.query('SELECT organization_id FROM organization_subscriptions', {
        transaction: ctx.transaction,
      }),
    );
    expect(subs.every((r) => r.organization_id === b.id)).toBe(true);
  });
  test('tenants without subscription rights cannot use the billing API', async () => {
    const warden = await addUser(a.id, { type: 'staff', roleCode: 'warden' });
    await T('post', '/subscription/checkout', warden.H, {
      planCode: 'standard',
      billingCycle: 'monthly',
    }).expect(403);
    await T('post', `/subscription/invoices/${inv.id}/pay/manual`, warden.H, {
      reference: 'WWWWWWW1',
      amount: 1,
      paidOn: new Date().toISOString(),
    }).expect(403);
  });
  test('the webhook endpoint is the only public billing route; others need a token', async () => {
    await request(app).get('/api/v1/subscription').expect(401);
    await request(app).get('/api/v1/platform/plans').expect(401);
  });
});

describe('lifecycle job (rolled-back sandbox)', () => {
  const DAY = 86400000;
  let o;
  beforeAll(async () => {
    o = await createOrg('OrgA', { plan: 'standard', status: 'active' });
  }, 60000);
  const sub = (ex) => core.latestSubscription(ex, o.id);
  const set = async (ex, sql, r = {}) =>
    ex.run(`UPDATE organization_subscriptions SET ${sql} WHERE organization_id=:o`, {
      o: o.id,
      ...r,
    });

  test('trial expiry', () =>
    platformSandbox(async (ex) => {
      await set(
        ex,
        "status='trialing', trial_ends_at = now() - interval '1 hour', current_period_end = now() - interval '1 hour'",
      );
      const out = await core.runLifecycle(ex, new Date());
      expect(out.expiredTrials).toBeGreaterThanOrEqual(1);
      expect((await sub(ex)).status).toBe('expired');
    }));
  test('unpaid period end -> past_due with 7-day grace -> expired', () =>
    platformSandbox(async (ex) => {
      const end = new Date('2030-01-31T00:00:00Z');
      await set(
        ex,
        "status='active', current_period_end=:end, cancel_at_period_end=false, grace_ends_at=NULL",
        { end },
      );
      await core.runLifecycle(ex, new Date(end.getTime() + DAY));
      let s = await sub(ex);
      expect(s.status).toBe('past_due');
      expect(new Date(s.grace_ends_at).getTime()).toBe(end.getTime() + core.GRACE_DAYS * DAY);
      expect(core.effectiveStatus(s, new Date(end.getTime() + 3 * DAY))).toBe('past_due');
      await core.runLifecycle(ex, new Date(end.getTime() + (core.GRACE_DAYS + 1) * DAY));
      s = await sub(ex);
      expect(s.status).toBe('expired');
    }));
  test('effectiveStatus enforces expiry even if the job never ran', () => {
    const s = {
      status: 'active',
      current_period_end: new Date(Date.now() - 30 * DAY),
      grace_ends_at: null,
      cancel_at_period_end: false,
    };
    expect(core.effectiveStatus(s)).toBe('expired');
    expect(core.effectiveStatus({ ...s, cancel_at_period_end: true })).toBe('cancelled');
    expect(
      core.effectiveStatus({ status: 'trialing', trial_ends_at: new Date(Date.now() - 1000) }),
    ).toBe('expired');
  });
  test('cancel_at_period_end -> cancelled, no renewal invoice', () =>
    platformSandbox(async (ex) => {
      const end = new Date('2030-02-28T00:00:00Z');
      await set(ex, "status='active', current_period_end=:end, cancel_at_period_end=true", { end });
      await core.runLifecycle(ex, new Date(end.getTime() + 1000));
      expect((await sub(ex)).status).toBe('cancelled');
      const inv = await ex.q(
        "SELECT 1 FROM subscription_invoices WHERE organization_id=:o AND kind='renewal'",
        { o: o.id },
      );
      expect(inv).toHaveLength(0);
    }));
  test('renewal invoice is issued ahead of period end, once, using the scheduled downgrade plan', () =>
    platformSandbox(async (ex) => {
      const now = new Date('2030-03-01T00:00:00Z');
      const end = new Date(now.getTime() + 3 * DAY);
      const [starter] = await ex.q("SELECT id FROM plans WHERE code='starter'");
      await set(
        ex,
        "status='active', current_period_end=:end, cancel_at_period_end=false, pending_plan_id=:p",
        { end, p: starter.id },
      );
      await core.runLifecycle(ex, now);
      await core.runLifecycle(ex, now); // second run must not duplicate
      const inv = await ex.q(
        "SELECT plan_id, total, kind, status FROM subscription_invoices WHERE organization_id=:o AND kind='renewal'",
        { o: o.id },
      );
      expect(inv).toHaveLength(1);
      expect(inv[0].plan_id).toBe(starter.id);
      expect(inv[0].total).toBe('1178.82');
    }));
  test('paying a renewal extends from the old period end (no lost days) and applies the scheduled plan', () =>
    platformSandbox(async (ex) => {
      const now = new Date();
      const end = new Date(now.getTime() + 3 * DAY);
      const [starter] = await ex.q("SELECT id FROM plans WHERE code='starter'");
      await set(
        ex,
        "status='active', current_period_end=:end, cancel_at_period_end=false, pending_plan_id=:p",
        { end, p: starter.id },
      );
      await core.runLifecycle(ex, now);
      const [inv] = await ex.q(
        "SELECT id FROM subscription_invoices WHERE organization_id=:o AND kind='renewal'",
        { o: o.id },
      );
      const r = await core.applyPaidInvoice(ex, inv.id, { now });
      expect(r.applied).toBe(true);
      const s = await sub(ex);
      expect(s.plan_id).toBe(starter.id);
      expect(s.pending_plan_id).toBeNull();
      expect(new Date(s.current_period_end).getTime()).toBeGreaterThan(end.getTime() + 27 * DAY);
      expect((await core.applyPaidInvoice(ex, inv.id)).applied).toBe(false); // idempotent
    }));
});

describe('platform billing admin', () => {
  let org;
  let planCode;
  beforeAll(async () => {
    org = await createOrg('PlatOrg', { plan: 'standard', status: 'active' });
    planCode = 'tst' + String(Date.now()).slice(-8);
  }, 60000);
  afterAll(async () => {
    await sequelize
      .query('DELETE FROM plan_features WHERE plan_id IN (SELECT id FROM plans WHERE code=:c)', {
        replacements: { c: planCode },
      })
      .catch(() => {});
  });
  test('plans can be read by support but only managed by super admin', async () => {
    expect((await P('get', '/plans', supH)).body.data.map((p) => p.code)).toEqual(
      expect.arrayContaining(['starter', 'standard', 'premium']),
    );
    await P('post', '/plans', supH, {
      code: planCode,
      name: 'T',
      priceMonthly: 10,
      priceYearly: 100,
    }).expect(403);
    await P('post', '/plans', saH, {
      code: 'BAD CODE',
      name: 'T',
      priceMonthly: 10,
      priceYearly: 100,
    }).expect(400);
    await P('post', '/plans', saH, {
      code: planCode,
      name: 'T',
      priceMonthly: -1,
      priceYearly: 100,
    }).expect(400);
  });
  test('super admin creates a plan with limits and gated groups; duplicate code conflicts', async () => {
    const c = await P('post', '/plans', saH, {
      code: planCode,
      name: 'Test plan',
      priceMonthly: 100,
      priceYearly: 1000,
      isPublic: false,
    });
    expect(c.status).toBe(200);
    await P('post', '/plans', saH, {
      code: planCode,
      name: 'Dup',
      priceMonthly: 1,
      priceYearly: 1,
    }).expect(409);
    await P('put', `/plans/${c.body.data.id}/features`, saH, {
      limits: { max_branches: 2, max_users: null },
      groups: { mess: true },
    }).expect(200);
    await P('put', `/plans/${c.body.data.id}/features`, saH, {
      limits: { bogus: 1 },
      groups: {},
    }).expect(400);
    const got = (await P('get', '/plans', saH)).body.data.find((p) => p.code === planCode);
    expect(got.features).toEqual(
      expect.arrayContaining([
        { key: 'max_branches', kind: 'limit', value: 2 },
        { key: 'group.mess', kind: 'flag', value: true },
      ]),
    );
    await P('patch', `/plans/${c.body.data.id}`, saH, { priceMonthly: 150 }).expect(200);
  });
  test('extending a subscription requires a reason and is audited', async () => {
    await P('post', `/organizations/${org.id}/subscription/extend`, supH, {
      days: 5,
      reason: 'goodwill extension',
    }).expect(403);
    await P('post', `/organizations/${org.id}/subscription/extend`, saH, { days: 5 }).expect(400);
    const before = (await P('get', `/organizations/${org.id}/billing`, saH)).body.data.subscription;
    const r = await P('post', `/organizations/${org.id}/subscription/extend`, saH, {
      days: 5,
      reason: 'goodwill extension',
    });
    expect(r.status).toBe(200);
    const after = (await P('get', `/organizations/${org.id}/billing`, saH)).body.data;
    expect(new Date(after.subscription.current_period_end).getTime()).toBeGreaterThan(
      new Date(before.current_period_end).getTime(),
    );
    expect(after.history.map((h) => h.event)).toContain('extended');
  });
  test('dashboard exposes subscription and revenue widgets', async () => {
    const d = (await P('get', '/dashboard', saH)).body.data;
    expect(d.subscriptions).toEqual(
      expect.objectContaining({ total: expect.any(Number), active: expect.any(Number) }),
    );
    expect(d.revenue.total).toMatch(/^\d+\.\d{2}$/);
    expect(typeof d.pendingManualPayments).toBe('number');
  });
  test('lists respond', async () => {
    for (const p of [
      '/subscriptions',
      '/invoices',
      '/payments',
      '/transactions',
      '/webhook-events',
      '/manual-payments?status=approved',
    ])
      expect((await P('get', p, saH)).status).toBe(200);
    expect((await P('get', '/transactions', supH)).status).toBe(403); // raw gateway data: super admin only
  });
});

describe('payment proof upload (Cloudinary, mocked secret)', () => {
  const cloudinary = require('../app/helpers/cloudinary');
  let a;
  let b;
  let savedCl;
  beforeAll(async () => {
    savedCl = { ...config.cloudinary };
    Object.assign(config.cloudinary, { cloudName: 'demo', apiKey: '12345', apiSecret: 'abcd' });
    a = await createOrg('OrgA', { plan: 'standard', status: 'trialing' });
    b = await createOrg('OrgB', { plan: 'standard', status: 'trialing' });
  }, 60000);
  afterAll(() => Object.assign(config.cloudinary, savedCl));
  const upload = (o, name = 'proof1') => {
    const publicId = `hms/${o.id}/payment_proof/${name}`;
    const version = 1700000000;
    return {
      publicId,
      version,
      signature: crypto
        .createHash('sha1')
        .update(`public_id=${publicId}&version=${version}abcd`)
        .digest('hex'),
      resourceType: 'image',
      bytes: 1234,
      format: 'png',
      originalFilename: 'p.png',
    };
  };
  test('signature matches the documented Cloudinary example', () => {
    expect(
      cloudinary.signParams(
        {
          eager: 'w_400,h_300,c_pad|w_260,h_200,c_crop',
          public_id: 'sample_image',
          timestamp: '1315060510',
        },
        'abcd',
      ),
    ).toBe('bfd09f95f331f558cbd1320e67aa8d488770583e');
  });
  test('upload signature is bound to the tenant folder and never exposes the secret', async () => {
    const r = await T('post', '/subscription/proof/signature', a.owner.H);
    expect(r.status).toBe(200);
    expect(r.body.data.folder).toBe(`hms/${a.id}/payment_proof`);
    expect(r.body.data.type).toBe('authenticated');
    expect(JSON.stringify(r.body)).not.toContain('abcd');
    const { signature, apiKey, cloudName, uploadUrl, maxBytes, ...params } = r.body.data;
    expect(signature).toBe(cloudinary.signParams(params));
  });
  test('registration verifies the signature and the folder', async () => {
    const ok1 = await T('post', '/subscription/proof', a.owner.H, upload(a));
    expect(ok1.status).toBe(201);
    await T('post', '/subscription/proof', a.owner.H, upload(a)).expect(409); // same file twice
    await T('post', '/subscription/proof', a.owner.H, {
      ...upload(a, 'proof2'),
      signature: 'f'.repeat(40),
    }).expect(400);
    await T('post', '/subscription/proof', a.owner.H, upload(b, 'stolen')).expect(403); // someone else's folder
    await T('post', '/subscription/proof', a.owner.H, {
      ...upload(a, 'proof3'),
      format: 'exe',
      signature: upload(a, 'proof3').signature,
    }).expect(422);
  });
  test('proof becomes mandatory for manual payments once uploads are configured; reviewers get a 5-minute signed link', async () => {
    const inv = (
      await T('post', '/subscription/checkout', a.owner.H, {
        planCode: 'standard',
        billingCycle: 'monthly',
      })
    ).body.data.invoice;
    const body = {
      reference: 'PROOFREF' + Date.now(),
      amount: Number(inv.total),
      paidOn: new Date().toISOString(),
    };
    await T('post', `/subscription/invoices/${inv.id}/pay/manual`, a.owner.H, body).expect(422);
    const file = (await T('post', '/subscription/proof', a.owner.H, upload(a, 'proof4'))).body.data
      .fileId;
    await T('post', `/subscription/invoices/${inv.id}/pay/manual`, b.owner.H, {
      ...body,
      proofFileId: file,
    }).expect(404); // another tenant's invoice
    const r = await T('post', `/subscription/invoices/${inv.id}/pay/manual`, a.owner.H, {
      ...body,
      proofFileId: file,
    });
    expect(r.status).toBe(201);
    const link = await P('get', `/manual-payments/${r.body.data.requestId}/proof`, supH);
    expect(link.status).toBe(200);
    expect(link.body.data.url).toMatch(
      /^https:\/\/api\.cloudinary\.com\/v1_1\/demo\/image\/download\?/,
    );
    expect(link.body.data.url).not.toContain('abcd');
    expect(link.body.data.expiresInSeconds).toBe(300);
  });
});
