// Tenant side of billing (hms_app, RLS): plans, current subscription, checkout, invoices, payments. Sequelize models only.
// Tenants can request payments but only the platform side (payments.platform) can mark one as succeeded.
const models = require('../../db/models');
const core = require('./billing.core');
const plans = require('./plan.service');
const razorpay = require('../../helpers/razorpay');
const cloudinary = require('../../helpers/cloudinary');
const config = require('../../../config');
const { paise } = require('./money');
const { audit } = require('../rbac/rbac.catalogue.service');
const { snake, snakeAll, pick } = require('../../helpers/rowify');
const { AppError, notFound, unprocessable, conflict } = require('../../../utils/lib/errors');

const {
  Plan,
  Organization,
  OrganizationSubscription,
  SubscriptionInvoice,
  SubscriptionPayment,
  ManualPaymentRequest,
  PaymentTransaction,
  FileAsset,
  SubscriptionHistory,
} = models;
const ex = (ctx) => core.executor(models.sequelize, ctx.transaction);
const t = (ctx) => ({ transaction: ctx.transaction });
const org = (ctx, w = {}) => ({ organizationId: ctx.organizationId, ...w });

const PLAN_KEYS = [
  'id',
  'code',
  'name',
  'description',
  'price_monthly',
  'price_yearly',
  'currency',
  'tax_percent',
  'trial_days',
];
const listPlans = async (ctx) => {
  const ps = await Plan.findAll({
    where: { isActive: true, isPublic: true },
    order: [['sort_order', 'ASC']],
    ...t(ctx),
  });
  const out = [];
  for (const p of ps) {
    const f = await plans.loadFeatures(p.id, models, ctx.transaction);
    out.push({ ...pick(p, PLAN_KEYS), limits: f.limits, groups: [...plans.allowedGroups(f)] });
  }
  return out;
};

async function current(ctx) {
  const sub = await core.latestSubscription(ex(ctx), ctx.organizationId);
  if (!sub) return { status: 'none' };
  const plan = await core.getPlan(ex(ctx), sub.plan_id);
  const pending = sub.pending_plan_id ? await core.getPlan(ex(ctx), sub.pending_plan_id) : null;
  const status = core.effectiveStatus(sub);
  const openInvoices = (
    await SubscriptionInvoice.findAll({
      where: org(ctx, { status: 'issued' }),
      order: [['issuedAt', 'DESC']],
      ...t(ctx),
    })
  ).map((i) => pick(i, ['id', 'invoice_number', 'kind', 'total', 'currency', 'due_at']));
  return {
    status,
    billingCycle: sub.billing_cycle,
    plan: { code: plan.code, name: plan.name },
    trialEndsAt: sub.trial_ends_at,
    currentPeriodStart: sub.current_period_start,
    currentPeriodEnd: sub.current_period_end,
    graceEndsAt: sub.grace_ends_at,
    cancelAtPeriodEnd: sub.cancel_at_period_end,
    pendingPlan: pending ? { code: pending.code, name: pending.name } : null,
    usage: await plans.usageSummary(ctx, plan.id),
    openInvoices,
    graceDays: core.GRACE_DAYS,
  };
}

async function checkout(ctx, d) {
  const r = await core.checkout(ex(ctx), {
    orgId: ctx.organizationId,
    planCode: d.planCode,
    cycle: d.billingCycle,
    userId: ctx.userId,
    violationsFn: (pid) => plans.violations(ctx, pid),
  });
  await audit(ctx, 'checkout', 'subscription', null, null, {
    plan: d.planCode,
    cycle: d.billingCycle,
    scheduled: !!r.scheduled,
  });
  return r;
}
async function cancel(ctx) {
  const sub = await core.latestSubscription(ex(ctx), ctx.organizationId, true);
  if (!sub || core.effectiveStatus(sub) !== 'active')
    throw unprocessable('Only an active paid subscription can be cancelled');
  await OrganizationSubscription.update(
    { cancelAtPeriodEnd: true, cancelledAt: new Date() },
    { where: { id: sub.id }, ...t(ctx) },
  );
  await core.addHistory(ex(ctx), {
    orgId: ctx.organizationId,
    subId: sub.id,
    event: 'cancel_requested',
    fromPlan: sub.plan_id,
    detail: { effective: sub.current_period_end },
    actorType: 'tenant',
    actorId: ctx.userId,
  });
  return { cancelAtPeriodEnd: true, effectiveAt: sub.current_period_end };
}
async function resume(ctx) {
  const sub = await core.latestSubscription(ex(ctx), ctx.organizationId, true);
  if (!sub || !sub.cancel_at_period_end || core.effectiveStatus(sub) !== 'active')
    throw unprocessable('Nothing to resume');
  await OrganizationSubscription.update(
    { cancelAtPeriodEnd: false, cancelledAt: null },
    { where: { id: sub.id }, ...t(ctx) },
  );
  await core.addHistory(ex(ctx), {
    orgId: ctx.organizationId,
    subId: sub.id,
    event: 'cancel_revoked',
    actorType: 'tenant',
    actorId: ctx.userId,
  });
  return { cancelAtPeriodEnd: false };
}
async function clearScheduledDowngrade(ctx) {
  await OrganizationSubscription.update(
    { pendingPlanId: null },
    { where: org(ctx, { pendingPlanId: { [require('sequelize').Op.ne]: null } }), ...t(ctx) },
  );
  return { cleared: true };
}

const INVOICE_KEYS = [
  'id',
  'invoice_number',
  'kind',
  'billing_cycle',
  'period_start',
  'period_end',
  'list_price',
  'credit_amount',
  'subtotal',
  'tax_percent',
  'tax_amount',
  'total',
  'currency',
  'status',
  'issued_at',
  'due_at',
  'paid_at',
];
const PLAN_NAME = [{ model: Plan, as: 'plan', attributes: ['name'], required: true }];
const listInvoices = async (ctx) =>
  (
    await SubscriptionInvoice.findAll({
      where: org(ctx),
      include: PLAN_NAME,
      order: [['issuedAt', 'DESC']],
      limit: 100,
      ...t(ctx),
    })
  ).map((i) => ({ ...pick(i, INVOICE_KEYS), plan_name: i.plan.name }));
async function getInvoice(ctx, id) {
  const i = await SubscriptionInvoice.findOne({
    where: org(ctx, { id }),
    include: PLAN_NAME,
    ...t(ctx),
  });
  if (!i) throw notFound('Invoice not found');
  const o = await Organization.findOne({
    where: { id: ctx.organizationId },
    attributes: ['name', 'address', 'city', 'state', 'pincode', 'email'],
    ...t(ctx),
  });
  return { ...snake(i), plan: undefined, plan_name: i.plan.name, billTo: o.get({ plain: true }) };
}
const listPayments = async (ctx) =>
  (
    await SubscriptionPayment.findAll({
      where: org(ctx),
      include: [
        {
          model: SubscriptionInvoice,
          as: 'invoice',
          attributes: ['invoiceNumber'],
          required: true,
        },
      ],
      order: [['created_at', 'DESC']],
      limit: 100,
      ...t(ctx),
    })
  ).map((p) => ({
    ...pick(p, [
      'id',
      'invoice_id',
      'method',
      'amount',
      'currency',
      'status',
      'failure_reason',
      'paid_at',
      'created_at',
    ]),
    invoice_number: p.invoice.invoiceNumber,
  }));
async function getPayment(ctx, id) {
  const p = await SubscriptionPayment.findOne({ where: org(ctx, { id }), ...t(ctx) });
  if (!p) throw notFound('Payment not found');
  return pick(p, [
    'id',
    'invoice_id',
    'method',
    'amount',
    'currency',
    'status',
    'failure_reason',
    'paid_at',
  ]);
}
async function openInvoice(ctx, id) {
  // Tenants hold no table-level UPDATE on invoices, so serialize on the subscription row (column-level UPDATE) instead.
  await OrganizationSubscription.findAll({
    where: org(ctx),
    attributes: ['id'],
    transaction: ctx.transaction,
    lock: ctx.transaction.LOCK.UPDATE,
  });
  const inv = snake(await SubscriptionInvoice.findOne({ where: org(ctx, { id }), ...t(ctx) }));
  if (!inv) throw notFound('Invoice not found');
  if (inv.status !== 'issued') throw unprocessable(`Invoice is ${inv.status}`);
  return inv;
}

/** Online payment: amount comes from OUR invoice, never from the client. Success is decided by the signed webhook. */
async function payWithRazorpay(ctx, invoiceId) {
  if (!razorpay.isConfigured())
    throw new AppError(503, 'PAYMENTS_NOT_CONFIGURED', 'Online payments are not configured');
  const inv = await openInvoice(ctx, invoiceId);
  if (
    await SubscriptionPayment.count({
      where: org(ctx, { invoiceId, status: 'pending_verification' }),
      ...t(ctx),
    })
  )
    throw conflict('A manual payment for this invoice is awaiting verification');
  const existing = await SubscriptionPayment.findOne({
    where: org(ctx, { invoiceId, method: 'razorpay', status: 'created' }),
    order: [['created_at', 'DESC']],
    ...t(ctx),
  });
  if (existing?.razorpayOrderId)
    return {
      paymentId: existing.id,
      orderId: existing.razorpayOrderId,
      keyId: config.razorpay.keyId,
      amount: paise(inv.total),
      currency: inv.currency,
      invoiceNumber: inv.invoice_number,
    };
  const order = await razorpay.createOrder({
    amountPaise: paise(inv.total),
    currency: inv.currency,
    receipt: inv.invoice_number.slice(-40),
    notes: { invoice: inv.invoice_number, organization_id: ctx.organizationId },
  });
  const pay = await SubscriptionPayment.create(
    {
      organizationId: ctx.organizationId,
      invoiceId,
      method: 'razorpay',
      amount: inv.total,
      currency: inv.currency,
      status: 'created',
      razorpayOrderId: order.id,
      createdBy: ctx.userId,
    },
    t(ctx),
  );
  await PaymentTransaction.create(
    {
      organizationId: ctx.organizationId,
      paymentId: pay.id,
      gateway: 'razorpay',
      type: 'order',
      gatewayRef: order.id,
      amount: inv.total,
      status: 'created',
      raw: { id: order.id, amount: order.amount, currency: order.currency },
    },
    t(ctx),
  );
  return {
    paymentId: pay.id,
    orderId: order.id,
    keyId: config.razorpay.keyId,
    amount: paise(inv.total),
    currency: inv.currency,
    invoiceNumber: inv.invoice_number,
  };
}

/** Manual (bank/UPI) payment: held until a Super Admin approves it. */
async function payManual(ctx, invoiceId, d) {
  const inv = await openInvoice(ctx, invoiceId);
  if (
    await SubscriptionPayment.count({
      where: org(ctx, { invoiceId, status: 'pending_verification' }),
      ...t(ctx),
    })
  )
    throw conflict('A payment for this invoice is already awaiting verification');
  if (
    String(d.amount) !== String(Number(inv.total).toFixed(2)) &&
    Number(d.amount) !== Number(inv.total)
  )
    throw unprocessable(`Amount must equal the invoice total (${inv.total})`);
  if (new Date(d.paidOn) > new Date(Date.now() + 86400000))
    throw unprocessable('Payment date cannot be in the future');
  const needProof = !!(config.cloudinary.cloudName && config.cloudinary.apiSecret);
  if (needProof && !d.proofFileId) throw unprocessable('Upload the payment proof first');
  if (
    d.proofFileId &&
    !(await FileAsset.count({
      where: org(ctx, { id: d.proofFileId, category: 'payment_proof', status: 'active' }),
      ...t(ctx),
    }))
  )
    throw notFound('Proof file not found');
  const pay = await SubscriptionPayment.create(
    {
      organizationId: ctx.organizationId,
      invoiceId,
      method: 'manual',
      amount: inv.total,
      currency: inv.currency,
      status: 'pending_verification',
      createdBy: ctx.userId,
    },
    t(ctx),
  );
  try {
    const req = await ManualPaymentRequest.create(
      {
        organizationId: ctx.organizationId,
        paymentId: pay.id,
        invoiceId,
        reference: d.reference,
        amount: inv.total,
        paidOn: d.paidOn,
        proofFileId: d.proofFileId || null,
        note: d.note || null,
        createdBy: ctx.userId,
      },
      t(ctx),
    );
    await audit(ctx, 'manual_payment_submitted', 'subscription_payment', pay.id, null, {
      invoice: inv.invoice_number,
    });
    return { paymentId: pay.id, requestId: req.id, status: req.status };
  } catch (e) {
    if (e.name === 'SequelizeUniqueConstraintError')
      throw conflict('This transaction reference has already been submitted');
    throw e;
  }
}
const listManual = async (ctx) =>
  (
    await ManualPaymentRequest.findAll({
      where: org(ctx),
      order: [['created_at', 'DESC']],
      limit: 100,
      ...t(ctx),
    })
  ).map((r) =>
    pick(r, [
      'id',
      'payment_id',
      'invoice_id',
      'reference',
      'amount',
      'paid_on',
      'status',
      'review_note',
      'created_at',
      'reviewed_at',
    ]),
  );
const organization = async (ctx) =>
  pick(
    await Organization.findOne({
      where: { id: ctx.organizationId },
      attributes: ['id', 'name', 'status'],
      ...t(ctx),
    }),
    ['id', 'name', 'status'],
  );
const PROOF_MAX_BYTES = 5 * 1024 * 1024;
const proofFolder = (ctx) => `hms/${ctx.organizationId}/payment_proof`;
/** Signed params so the browser can upload ONE proof file straight to the tenant's own Cloudinary folder. */
const proofSignature = async (ctx) =>
  cloudinary.uploadSignature({ folder: proofFolder(ctx), maxBytes: PROOF_MAX_BYTES });
/** Register an uploaded proof. Trusts nothing from the client except what Cloudinary's signature vouches for. */
async function registerProof(ctx, d) {
  if (!cloudinary.isConfigured())
    throw new AppError(503, 'FILES_NOT_CONFIGURED', 'File uploads are not configured');
  if (!d.publicId.startsWith(proofFolder(ctx) + '/'))
    throw new AppError(403, 'FORBIDDEN', 'File does not belong to your organization');
  if (!cloudinary.verifyUploadResult(d))
    throw new AppError(400, 'BAD_SIGNATURE', 'Upload signature is invalid');
  if (d.bytes > PROOF_MAX_BYTES) throw unprocessable('Proof file is too large (max 5 MB)');
  if (!['jpg', 'jpeg', 'png', 'pdf', 'webp'].includes(String(d.format).toLowerCase()))
    throw unprocessable('Proof must be an image or PDF');
  try {
    const f = await FileAsset.create(
      {
        organizationId: ctx.organizationId,
        category: 'payment_proof',
        publicId: d.publicId,
        resourceType: d.resourceType,
        deliveryType: 'authenticated',
        format: String(d.format).toLowerCase(),
        bytes: d.bytes,
        originalFilename: (d.originalFilename || '').slice(0, 255) || null,
        uploadedBy: ctx.userId,
      },
      t(ctx),
    );
    return { fileId: f.id };
  } catch (e) {
    if (e.name === 'SequelizeUniqueConstraintError')
      throw conflict('This file is already registered');
    throw e;
  }
}
const history = async (ctx) =>
  (
    await SubscriptionHistory.findAll({
      where: org(ctx),
      order: [['created_at', 'DESC']],
      limit: 100,
      ...t(ctx),
    })
  ).map((h) =>
    pick(h, ['event', 'from_status', 'to_status', 'detail', 'actor_type', 'created_at']),
  );
module.exports = {
  listPlans,
  current,
  checkout,
  cancel,
  resume,
  clearScheduledDowngrade,
  listInvoices,
  getInvoice,
  listPayments,
  getPayment,
  payWithRazorpay,
  payManual,
  listManual,
  history,
  organization,
  proofSignature,
  registerProof,
};
