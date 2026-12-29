// Billing domain logic shared by tenant requests (hms_app, RLS) and platform jobs/webhooks (hms_platform).
// Every function takes an executor `ex = { q(sql, repl) -> rows, run(sql, repl) }` bound to ONE transaction.
const { QueryTypes } = require('sequelize');
const { D, str, priceInvoice, unusedCredit } = require('./money');
const { addCycle, addDays, financialYear } = require('./periods');
const { AppError, unprocessable, notFound } = require('../../../utils/lib/errors');

const GRACE_DAYS = Number(process.env.SUBSCRIPTION_GRACE_DAYS || 7);
const RENEWAL_NOTICE_DAYS = 7;
const executor = (db, transaction) => ({
  q: (sql, replacements = {}) => db.query(sql, { replacements, type: QueryTypes.SELECT, transaction }),
  run: (sql, replacements = {}) => db.query(sql, { replacements, transaction }),
  db, transaction,
});

/** Status as of `now`, independent of whether the lifecycle job has run yet (enforcement never waits for cron). */
function effectiveStatus(sub, now = new Date()) {
  if (!sub) return 'none';
  const t = (x) => (x ? new Date(x).getTime() : null); const n = now.getTime();
  switch (sub.status) {
    case 'trialing': return t(sub.trial_ends_at) > n ? 'trialing' : 'expired';
    case 'active': {
      const end = t(sub.current_period_end);
      if (n < end) return 'active';
      if (sub.cancel_at_period_end) return 'cancelled';
      const grace = t(sub.grace_ends_at) ?? end + GRACE_DAYS * 86400000;
      return n < grace ? 'past_due' : 'expired';
    }
    case 'past_due': return n < (t(sub.grace_ends_at) ?? 0) ? 'past_due' : 'expired';
    default: return sub.status; // expired | cancelled
  }
}

const getPlanByCode = async (ex, code) => (await ex.q('SELECT * FROM plans WHERE code=:code AND is_active', { code }))[0];
const getPlan = async (ex, id) => (await ex.q('SELECT * FROM plans WHERE id=:id', { id }))[0];
const latestSubscription = async (ex, orgId, lock = false) =>
  (await ex.q(`SELECT * FROM organization_subscriptions WHERE organization_id=:orgId ORDER BY created_at DESC LIMIT 1 ${lock ? 'FOR UPDATE' : ''}`, { orgId }))[0];
const cyclePrice = (plan, cycle) => (cycle === 'yearly' ? plan.price_yearly : plan.price_monthly);

async function addHistory(ex, { orgId, subId, event, fromPlan, toPlan, fromStatus, toStatus, detail, actorType = 'system', actorId = null }) {
  await ex.run(`INSERT INTO subscription_history (organization_id, subscription_id, event, from_plan_id, to_plan_id, from_status, to_status, detail, actor_type, actor_id)
    VALUES (:orgId,:subId,:event,:fromPlan,:toPlan,:fromStatus,:toStatus,:detail,:actorType,:actorId)`,
  { orgId, subId, event, fromPlan: fromPlan || null, toPlan: toPlan || null, fromStatus: fromStatus || null, toStatus: toStatus || null, detail: detail ? JSON.stringify(detail) : null, actorType, actorId });
}

/** Start the free trial for a brand-new organization (called inside the registration transaction). */
async function startTrial(ex, orgId, actorId) {
  const [plan] = await ex.q('SELECT * FROM plans WHERE is_trial_default AND is_active LIMIT 1');
  if (!plan) throw new AppError(500, 'NO_TRIAL_PLAN', 'No trial plan configured');
  const now = new Date(); const end = addDays(now, plan.trial_days);
  const [s] = await ex.q(`INSERT INTO organization_subscriptions (organization_id, plan_id, status, trial_ends_at, current_period_start, current_period_end)
    VALUES (:orgId,:planId,'trialing',:end,:now,:end) RETURNING id`, { orgId, planId: plan.id, end, now });
  await addHistory(ex, { orgId, subId: s.id, event: 'trial_started', toPlan: plan.id, toStatus: 'trialing', detail: { days: plan.trial_days }, actorType: 'tenant', actorId });
  return s.id;
}

async function createInvoiceRow(ex, { orgId, subId, plan, kind, cycle, start, end, credit = 0 }) {
  const price = priceInvoice({ listPrice: cyclePrice(plan, cycle), credit, taxPercent: plan.tax_percent });
  if (D(price.total).lte(0)) throw unprocessable('This plan has no payable amount');
  const [{ n }] = await ex.q("SELECT next_sequence(NULL::uuid, 'subscription_invoice', :fy) AS n", { fy: financialYear() });
  const number = `HMS/${financialYear()}/${String(n).padStart(6, '0')}`;
  const [inv] = await ex.q(`INSERT INTO subscription_invoices (organization_id, subscription_id, invoice_number, plan_id, kind, billing_cycle, period_start, period_end,
      list_price, credit_amount, subtotal, tax_percent, tax_amount, total, currency, due_at)
    VALUES (:orgId,:subId,:number,:planId,:kind,:cycle,:start,:end,:list,:credit,:subtotal,:taxPercent,:tax,:total,:currency,:due) RETURNING *`,
  { orgId, subId, number, planId: plan.id, kind, cycle, start, end, list: price.listPrice, credit: price.credit, subtotal: price.subtotal, taxPercent: plan.tax_percent, tax: price.tax, total: price.total, currency: plan.currency, due: addDays(new Date(), 7) });
  return inv;
}

/**
 * Tenant checkout. Decides invoice kind from the current subscription:
 *  - no live plan / trial -> new;  same plan -> renewal (starts at current period end);
 *  - higher price -> upgrade (starts now, unused paid time credited);  lower price -> downgrade scheduled for period end.
 * `violations(planId)` blocks downgrades that current usage would break.
 */
async function checkout(ex, { orgId, planCode, cycle, userId, violationsFn, now = new Date() }) {
  const plan = await getPlanByCode(ex, planCode);
  if (!plan) throw notFound('Plan not found');
  if (!plan.is_public && !plan.is_trial_default) throw notFound('Plan not found');
  if (D(cyclePrice(plan, cycle)).lte(0)) throw unprocessable('This plan cannot be purchased online');
  const sub = await latestSubscription(ex, orgId, true);
  if (!sub) throw new AppError(402, 'SUBSCRIPTION_REQUIRED', 'No subscription found');
  const eff = effectiveStatus(sub, now);
  const cur = await getPlan(ex, sub.plan_id);
  const perMonth = (p, c) => D(cyclePrice(p, c)).div(c === 'yearly' ? 12 : 1);

  let kind; let start = now; let credit = 0;
  if (['trialing', 'expired', 'cancelled', 'none'].includes(eff)) kind = 'new';
  else if (plan.id === cur.id) { kind = 'renewal'; start = eff === 'active' ? new Date(sub.current_period_end) : now; }
  else if (perMonth(plan, cycle).gt(perMonth(cur, sub.billing_cycle || 'monthly'))) {
    kind = 'upgrade';
    const [last] = await ex.q("SELECT subtotal, period_start, period_end FROM subscription_invoices WHERE organization_id=:orgId AND subscription_id=:sid AND status='paid' ORDER BY paid_at DESC LIMIT 1", { orgId, sid: sub.id });
    credit = last ? unusedCredit({ paidSubtotal: last.subtotal, periodStart: last.period_start, periodEnd: last.period_end, now }) : 0;
  } else {
    // Downgrade: takes effect at the end of the paid period, only if usage already fits the smaller plan.
    const bad = await violationsFn(plan.id);
    if (bad.length) throw unprocessable('Your current usage exceeds the limits of that plan', { violations: bad });
    await ex.run('UPDATE organization_subscriptions SET pending_plan_id=:p WHERE id=:id', { p: plan.id, id: sub.id });
    await addHistory(ex, { orgId, subId: sub.id, event: 'downgrade_scheduled', fromPlan: cur.id, toPlan: plan.id, detail: { effective: sub.current_period_end }, actorType: 'tenant', actorId: userId });
    return { scheduled: true, effectiveAt: sub.current_period_end, plan: { code: plan.code, name: plan.name } };
  }

  // Re-use an identical open invoice instead of piling up duplicates.
  const [open] = await ex.q("SELECT * FROM subscription_invoices WHERE organization_id=:orgId AND subscription_id=:sid AND status='issued' AND plan_id=:pid AND billing_cycle=:cycle AND kind=:kind ORDER BY issued_at DESC LIMIT 1", { orgId, sid: sub.id, pid: plan.id, cycle, kind });
  if (open) return { invoice: open, reused: true };
  const invoice = await createInvoiceRow(ex, { orgId, subId: sub.id, plan, kind, cycle, start, end: addCycle(start, cycle), credit });
  await addHistory(ex, { orgId, subId: sub.id, event: 'invoice_issued', toPlan: plan.id, detail: { invoice: invoice.invoice_number, kind, total: invoice.total }, actorType: 'tenant', actorId: userId });
  return { invoice, reused: false };
}

/**
 * Apply a PAID invoice to the subscription. Idempotent (a second call is a no-op), runs inside the caller's
 * transaction with the invoice row locked. Only ever invoked from platform context (webhook / manual approval).
 */
async function applyPaidInvoice(ex, invoiceId, { actorType = 'system', actorId = null, now = new Date() } = {}) {
  const [inv] = await ex.q('SELECT * FROM subscription_invoices WHERE id=:id FOR UPDATE', { id: invoiceId });
  if (!inv) throw notFound('Invoice not found');
  if (inv.status === 'paid') return { applied: false, reason: 'already_paid' };
  if (inv.status !== 'issued') throw unprocessable(`Invoice is ${inv.status}`);
  const sub = (await ex.q('SELECT * FROM organization_subscriptions WHERE id=:id FOR UPDATE', { id: inv.subscription_id }))[0];
  const eff = effectiveStatus(sub, now);
  const live = eff === 'active';
  let start; let end;
  if (inv.kind === 'renewal' && live) start = new Date(sub.current_period_end); else start = now;
  end = addCycle(start, inv.billing_cycle);

  await ex.run("UPDATE subscription_invoices SET status='paid', paid_at=:now WHERE id=:id", { now, id: inv.id });
  await ex.run('UPDATE subscription_invoices SET status=\'void\' WHERE organization_id=:o AND subscription_id=:s AND status=\'issued\' AND id<>:id', { o: inv.organization_id, s: inv.subscription_id, id: inv.id });
  // A renewal on a live subscription extends it; everything else starts a fresh period now.
  const periodStart = inv.kind === 'renewal' && live ? sub.current_period_start : start;
  await ex.run(`UPDATE organization_subscriptions SET plan_id=:plan, status='active', billing_cycle=:cycle, current_period_start=:ps, current_period_end=:pe,
      grace_ends_at=NULL, cancel_at_period_end=false, cancelled_at=NULL, trial_ends_at=NULL,
      pending_plan_id = CASE WHEN pending_plan_id = :plan THEN NULL ELSE pending_plan_id END WHERE id=:id`,
  { plan: inv.plan_id, cycle: inv.billing_cycle, ps: periodStart, pe: end, id: sub.id });
  // Plan/feature set changed => invalidate cached permission sets of this organization.
  await ex.run('UPDATE organizations SET authz_version = authz_version + 1 WHERE id=:id', { id: inv.organization_id });
  await addHistory(ex, { orgId: inv.organization_id, subId: sub.id, event: inv.kind === 'renewal' ? 'renewed' : inv.kind === 'upgrade' ? 'upgraded' : 'activated',
    fromPlan: sub.plan_id, toPlan: inv.plan_id, fromStatus: sub.status, toStatus: 'active', detail: { invoice: inv.invoice_number, periodEnd: end }, actorType, actorId });
  return { applied: true, periodEnd: end, plan_id: inv.plan_id, organization_id: inv.organization_id };
}

/**
 * Periodic job (hms_platform): trial/period expiry, grace, cancellation at period end and renewal invoices.
 * Safe to run any time and as often as you like.
 */
async function runLifecycle(ex, now = new Date()) {
  const out = { expiredTrials: 0, pastDue: 0, expired: 0, cancelled: 0, renewalInvoices: 0 };
  const move = async (s, to, event, extra = {}) => {
    await ex.run('UPDATE organization_subscriptions SET status=:to, grace_ends_at=COALESCE(:grace, grace_ends_at) WHERE id=:id', { to, grace: extra.grace || null, id: s.id });
    await addHistory(ex, { orgId: s.organization_id, subId: s.id, event, fromPlan: s.plan_id, fromStatus: s.status, toStatus: to, detail: extra.detail });
    await ex.run('UPDATE organizations SET authz_version = authz_version + 1 WHERE id=:id', { id: s.organization_id });
  };
  for (const s of await ex.q("SELECT * FROM organization_subscriptions WHERE status='trialing' AND trial_ends_at <= :now FOR UPDATE", { now })) { await move(s, 'expired', 'trial_expired'); out.expiredTrials++; }
  for (const s of await ex.q("SELECT * FROM organization_subscriptions WHERE status='active' AND current_period_end <= :now FOR UPDATE", { now })) {
    if (s.cancel_at_period_end) { await move(s, 'cancelled', 'cancelled_at_period_end'); out.cancelled++; }
    else { await move(s, 'past_due', 'payment_overdue', { grace: addDays(s.current_period_end, GRACE_DAYS) }); out.pastDue++; }
  }
  for (const s of await ex.q("SELECT * FROM organization_subscriptions WHERE status='past_due' AND grace_ends_at <= :now FOR UPDATE", { now })) { await move(s, 'expired', 'grace_expired'); out.expired++; }
  // Renewal invoices ahead of period end (uses a scheduled downgrade plan if there is one).
  const due = await ex.q(`SELECT s.* FROM organization_subscriptions s WHERE s.status='active' AND NOT s.cancel_at_period_end AND s.current_period_end <= :horizon
      AND NOT EXISTS (SELECT 1 FROM subscription_invoices i WHERE i.subscription_id = s.id AND i.status='issued' AND i.kind='renewal' AND i.period_start >= s.current_period_end)`, { horizon: addDays(now, RENEWAL_NOTICE_DAYS) });
  for (const s of due) {
    const plan = await getPlan(ex, s.pending_plan_id || s.plan_id);
    if (!plan || !plan.is_active || D(cyclePrice(plan, s.billing_cycle)).lte(0)) continue;
    const start = new Date(s.current_period_end);
    const inv = await createInvoiceRow(ex, { orgId: s.organization_id, subId: s.id, plan, kind: 'renewal', cycle: s.billing_cycle, start, end: addCycle(start, s.billing_cycle) });
    await addHistory(ex, { orgId: s.organization_id, subId: s.id, event: 'renewal_invoice_issued', toPlan: plan.id, detail: { invoice: inv.invoice_number } });
    out.renewalInvoices++;
  }
  return out;
}
module.exports = { executor, effectiveStatus, getPlanByCode, getPlan, latestSubscription, cyclePrice, addHistory, startTrial, checkout, applyPaidInvoice, runLifecycle, createInvoiceRow, GRACE_DAYS, str };
