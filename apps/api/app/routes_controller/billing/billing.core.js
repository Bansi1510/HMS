// Billing domain logic shared by tenant requests (hms_app, RLS) and platform jobs/webhooks (hms_platform).
// Every function takes an executor `ex = { M, transaction }`: `M` is the model set of the calling connection
// (tenant models or the Super Admin models) and the transaction is the ONE transaction the work runs in.
// Rows are returned as plain snake_case objects (see helpers/rowify).
const { Op, literal } = require('sequelize');
const { D, str, priceInvoice, unusedCredit } = require('./money');
const { addCycle, addDays, financialYear } = require('./periods');
const { AppError, unprocessable, notFound } = require('../../../utils/lib/errors');
const { snake, snakeAll } = require('../../helpers/rowify');
const { nextSequenceGlobal } = require('../../db/dbFunctions');

const GRACE_DAYS = Number(process.env.SUBSCRIPTION_GRACE_DAYS || 7);
const RENEWAL_NOTICE_DAYS = 7;
const executor = (db, transaction) => ({
  M: db.models,
  db,
  transaction,
  t: { transaction },
  lock: { transaction, lock: transaction.LOCK.UPDATE },
});

/** Status as of `now`, independent of whether the lifecycle job has run yet (enforcement never waits for cron). */
function effectiveStatus(sub, now = new Date()) {
  if (!sub) return 'none';
  const t = (x) => (x ? new Date(x).getTime() : null);
  const n = now.getTime();
  switch (sub.status) {
    case 'trialing':
      return t(sub.trial_ends_at) > n ? 'trialing' : 'expired';
    case 'active': {
      const end = t(sub.current_period_end);
      if (n < end) return 'active';
      if (sub.cancel_at_period_end) return 'cancelled';
      const grace = t(sub.grace_ends_at) ?? end + GRACE_DAYS * 86400000;
      return n < grace ? 'past_due' : 'expired';
    }
    case 'past_due':
      return n < (t(sub.grace_ends_at) ?? 0) ? 'past_due' : 'expired';
    default:
      return sub.status; // expired | cancelled
  }
}

const getPlanByCode = async (ex, code) =>
  snake(await ex.M.Plan.findOne({ where: { code, isActive: true }, ...ex.t }));
const getPlan = async (ex, id) => snake(await ex.M.Plan.findByPk(id, ex.t));
const latestSubscription = async (ex, orgId, lock = false) =>
  snake(
    await ex.M.OrganizationSubscription.findOne({
      where: { organizationId: orgId },
      order: [['created_at', 'DESC']],
      ...(lock ? ex.lock : ex.t),
    }),
  );
const cyclePrice = (plan, cycle) => (cycle === 'yearly' ? plan.price_yearly : plan.price_monthly);
/** Bump organizations.authz_version so cached permission sets are invalidated (no updated_at touch: platform holds column-level rights). */
const bumpAuthz = (ex, id) =>
  ex.M.Organization.update(
    { authzVersion: literal('authz_version + 1') },
    { where: { id }, silent: true, ...ex.t },
  );

async function addHistory(
  ex,
  {
    orgId,
    subId,
    event,
    fromPlan,
    toPlan,
    fromStatus,
    toStatus,
    detail,
    actorType = 'system',
    actorId = null,
  },
) {
  await ex.M.SubscriptionHistory.create(
    {
      organizationId: orgId,
      subscriptionId: subId,
      event,
      fromPlanId: fromPlan || null,
      toPlanId: toPlan || null,
      fromStatus: fromStatus || null,
      toStatus: toStatus || null,
      detail: detail || null,
      actorType,
      actorId,
    },
    ex.t,
  );
}

/** Start the free trial for a brand-new organization (called inside the registration transaction). */
async function startTrial(ex, orgId, actorId) {
  const plan = snake(
    await ex.M.Plan.findOne({ where: { isTrialDefault: true, isActive: true }, ...ex.t }),
  );
  if (!plan) throw new AppError(500, 'NO_TRIAL_PLAN', 'No trial plan configured');
  const now = new Date();
  const end = addDays(now, plan.trial_days);
  const s = await ex.M.OrganizationSubscription.create(
    {
      organizationId: orgId,
      planId: plan.id,
      status: 'trialing',
      trialEndsAt: end,
      currentPeriodStart: now,
      currentPeriodEnd: end,
    },
    ex.t,
  );
  await addHistory(ex, {
    orgId,
    subId: s.id,
    event: 'trial_started',
    toPlan: plan.id,
    toStatus: 'trialing',
    detail: { days: plan.trial_days },
    actorType: 'tenant',
    actorId,
  });
  return s.id;
}

async function createInvoiceRow(ex, { orgId, subId, plan, kind, cycle, start, end, credit = 0 }) {
  const price = priceInvoice({
    listPrice: cyclePrice(plan, cycle),
    credit,
    taxPercent: plan.tax_percent,
  });
  if (D(price.total).lte(0)) throw unprocessable('This plan has no payable amount');
  const n = await nextSequenceGlobal(ex.M, ex.transaction, 'subscription_invoice', financialYear());
  const number = `HMS/${financialYear()}/${String(n).padStart(6, '0')}`;
  const inv = await ex.M.SubscriptionInvoice.create(
    {
      organizationId: orgId,
      subscriptionId: subId,
      invoiceNumber: number,
      planId: plan.id,
      kind,
      billingCycle: cycle,
      periodStart: start,
      periodEnd: end,
      listPrice: price.listPrice,
      creditAmount: price.credit,
      subtotal: price.subtotal,
      taxPercent: plan.tax_percent,
      taxAmount: price.tax,
      total: price.total,
      currency: plan.currency,
      dueAt: addDays(new Date(), 7),
    },
    ex.t,
  );
  return snake(inv);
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
  if (D(cyclePrice(plan, cycle)).lte(0))
    throw unprocessable('This plan cannot be purchased online');
  const sub = await latestSubscription(ex, orgId, true);
  if (!sub) throw new AppError(402, 'SUBSCRIPTION_REQUIRED', 'No subscription found');
  const eff = effectiveStatus(sub, now);
  const cur = await getPlan(ex, sub.plan_id);
  const perMonth = (p, c) => D(cyclePrice(p, c)).div(c === 'yearly' ? 12 : 1);

  let kind;
  let start = now;
  let credit = 0;
  if (['trialing', 'expired', 'cancelled', 'none'].includes(eff)) kind = 'new';
  else if (plan.id === cur.id) {
    kind = 'renewal';
    start = eff === 'active' ? new Date(sub.current_period_end) : now;
  } else if (perMonth(plan, cycle).gt(perMonth(cur, sub.billing_cycle || 'monthly'))) {
    kind = 'upgrade';
    const last = await ex.M.SubscriptionInvoice.findOne({
      where: { organizationId: orgId, subscriptionId: sub.id, status: 'paid' },
      order: [['paidAt', 'DESC']],
      ...ex.t,
    });
    credit = last
      ? unusedCredit({
          paidSubtotal: last.subtotal,
          periodStart: last.periodStart,
          periodEnd: last.periodEnd,
          now,
        })
      : 0;
  } else {
    // Downgrade: takes effect at the end of the paid period, only if usage already fits the smaller plan.
    const bad = await violationsFn(plan.id);
    if (bad.length)
      throw unprocessable('Your current usage exceeds the limits of that plan', {
        violations: bad,
      });
    await ex.M.OrganizationSubscription.update(
      { pendingPlanId: plan.id },
      { where: { id: sub.id }, ...ex.t },
    );
    await addHistory(ex, {
      orgId,
      subId: sub.id,
      event: 'downgrade_scheduled',
      fromPlan: cur.id,
      toPlan: plan.id,
      detail: { effective: sub.current_period_end },
      actorType: 'tenant',
      actorId: userId,
    });
    return {
      scheduled: true,
      effectiveAt: sub.current_period_end,
      plan: { code: plan.code, name: plan.name },
    };
  }

  // Re-use an identical open invoice instead of piling up duplicates.
  const open = snake(
    await ex.M.SubscriptionInvoice.findOne({
      where: {
        organizationId: orgId,
        subscriptionId: sub.id,
        status: 'issued',
        planId: plan.id,
        billingCycle: cycle,
        kind,
      },
      order: [['issuedAt', 'DESC']],
      ...ex.t,
    }),
  );
  if (open) return { invoice: open, reused: true };
  const invoice = await createInvoiceRow(ex, {
    orgId,
    subId: sub.id,
    plan,
    kind,
    cycle,
    start,
    end: addCycle(start, cycle),
    credit,
  });
  await addHistory(ex, {
    orgId,
    subId: sub.id,
    event: 'invoice_issued',
    toPlan: plan.id,
    detail: { invoice: invoice.invoice_number, kind, total: invoice.total },
    actorType: 'tenant',
    actorId: userId,
  });
  return { invoice, reused: false };
}

/**
 * Apply a PAID invoice to the subscription. Idempotent (a second call is a no-op), runs inside the caller's
 * transaction with the invoice row locked. Only ever invoked from platform context (webhook / manual approval).
 */
async function applyPaidInvoice(
  ex,
  invoiceId,
  { actorType = 'system', actorId = null, now = new Date() } = {},
) {
  const invRow = await ex.M.SubscriptionInvoice.findOne({ where: { id: invoiceId }, ...ex.lock });
  if (!invRow) throw notFound('Invoice not found');
  const inv = snake(invRow);
  if (inv.status === 'paid') return { applied: false, reason: 'already_paid' };
  if (inv.status !== 'issued') throw unprocessable(`Invoice is ${inv.status}`);
  const subRow = await ex.M.OrganizationSubscription.findOne({
    where: { id: inv.subscription_id },
    ...ex.lock,
  });
  const sub = snake(subRow);
  const eff = effectiveStatus(sub, now);
  const live = eff === 'active';
  let start;
  if (inv.kind === 'renewal' && live) start = new Date(sub.current_period_end);
  else start = now;
  const end = addCycle(start, inv.billing_cycle);

  await ex.M.SubscriptionInvoice.update(
    { status: 'paid', paidAt: now },
    { where: { id: inv.id }, ...ex.t },
  );
  await ex.M.SubscriptionInvoice.update(
    { status: 'void' },
    {
      where: {
        organizationId: inv.organization_id,
        subscriptionId: inv.subscription_id,
        status: 'issued',
        id: { [Op.ne]: inv.id },
      },
      ...ex.t,
    },
  );
  // A renewal on a live subscription extends it; everything else starts a fresh period now.
  const periodStart = inv.kind === 'renewal' && live ? sub.current_period_start : start;
  await subRow.update(
    {
      planId: inv.plan_id,
      status: 'active',
      billingCycle: inv.billing_cycle,
      currentPeriodStart: periodStart,
      currentPeriodEnd: end,
      graceEndsAt: null,
      cancelAtPeriodEnd: false,
      cancelledAt: null,
      trialEndsAt: null,
      pendingPlanId: sub.pending_plan_id === inv.plan_id ? null : sub.pending_plan_id,
    },
    ex.t,
  );
  // Plan/feature set changed => invalidate cached permission sets of this organization.
  await bumpAuthz(ex, inv.organization_id);
  await addHistory(ex, {
    orgId: inv.organization_id,
    subId: sub.id,
    event: inv.kind === 'renewal' ? 'renewed' : inv.kind === 'upgrade' ? 'upgraded' : 'activated',
    fromPlan: sub.plan_id,
    toPlan: inv.plan_id,
    fromStatus: sub.status,
    toStatus: 'active',
    detail: { invoice: inv.invoice_number, periodEnd: end },
    actorType,
    actorId,
  });
  return {
    applied: true,
    periodEnd: end,
    plan_id: inv.plan_id,
    organization_id: inv.organization_id,
  };
}

/**
 * Periodic job (hms_platform): trial/period expiry, grace, cancellation at period end and renewal invoices.
 * Safe to run any time and as often as you like.
 */
async function runLifecycle(ex, now = new Date()) {
  const out = { expiredTrials: 0, pastDue: 0, expired: 0, cancelled: 0, renewalInvoices: 0 };
  const Sub = ex.M.OrganizationSubscription;
  const move = async (s, to, event, extra = {}) => {
    await Sub.update(
      { status: to, ...(extra.grace ? { graceEndsAt: extra.grace } : {}) },
      { where: { id: s.id }, ...ex.t },
    );
    await addHistory(ex, {
      orgId: s.organization_id,
      subId: s.id,
      event,
      fromPlan: s.plan_id,
      fromStatus: s.status,
      toStatus: to,
      detail: extra.detail,
    });
    await bumpAuthz(ex, s.organization_id);
  };
  for (const s of snakeAll(
    await Sub.findAll({
      where: { status: 'trialing', trialEndsAt: { [Op.lte]: now } },
      ...ex.lock,
    }),
  )) {
    await move(s, 'expired', 'trial_expired');
    out.expiredTrials++;
  }
  for (const s of snakeAll(
    await Sub.findAll({
      where: { status: 'active', currentPeriodEnd: { [Op.lte]: now } },
      ...ex.lock,
    }),
  )) {
    if (s.cancel_at_period_end) {
      await move(s, 'cancelled', 'cancelled_at_period_end');
      out.cancelled++;
    } else {
      await move(s, 'past_due', 'payment_overdue', {
        grace: addDays(s.current_period_end, GRACE_DAYS),
      });
      out.pastDue++;
    }
  }
  for (const s of snakeAll(
    await Sub.findAll({
      where: { status: 'past_due', graceEndsAt: { [Op.lte]: now } },
      ...ex.lock,
    }),
  )) {
    await move(s, 'expired', 'grace_expired');
    out.expired++;
  }
  // Renewal invoices ahead of period end (uses a scheduled downgrade plan if there is one).
  const candidates = snakeAll(
    await Sub.findAll({
      where: {
        status: 'active',
        cancelAtPeriodEnd: false,
        currentPeriodEnd: { [Op.lte]: addDays(now, RENEWAL_NOTICE_DAYS) },
      },
      ...ex.t,
    }),
  );
  for (const s of candidates) {
    const has = await ex.M.SubscriptionInvoice.count({
      where: {
        subscriptionId: s.id,
        status: 'issued',
        kind: 'renewal',
        periodStart: { [Op.gte]: s.current_period_end },
      },
      ...ex.t,
    });
    if (has) continue;
    const plan = await getPlan(ex, s.pending_plan_id || s.plan_id);
    if (!plan || !plan.is_active || D(cyclePrice(plan, s.billing_cycle)).lte(0)) continue;
    const start = new Date(s.current_period_end);
    const inv = await createInvoiceRow(ex, {
      orgId: s.organization_id,
      subId: s.id,
      plan,
      kind: 'renewal',
      cycle: s.billing_cycle,
      start,
      end: addCycle(start, s.billing_cycle),
    });
    await addHistory(ex, {
      orgId: s.organization_id,
      subId: s.id,
      event: 'renewal_invoice_issued',
      toPlan: plan.id,
      detail: { invoice: inv.invoice_number },
    });
    out.renewalInvoices++;
  }
  return out;
}
module.exports = {
  executor,
  effectiveStatus,
  getPlanByCode,
  getPlan,
  latestSubscription,
  cyclePrice,
  addHistory,
  startTrial,
  checkout,
  applyPaidInvoice,
  runLifecycle,
  createInvoiceRow,
  bumpAuthz,
  GRACE_DAYS,
  str,
};
