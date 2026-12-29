const { QueryTypes } = require('sequelize');
const { sequelize } = require('../../db');
const core = require('./billing.core');
const plans = require('./plan.service');
const razorpay = require('../../helpers/razorpay');
const cloudinary = require('../../helpers/cloudinary');
const config = require('../../../config');
const { paise } = require('./money');
const { audit } = require('../rbac/rbac.catalogue.service');
const { AppError, notFound, unprocessable, conflict } = require('../../../utils/lib/errors');

const ex = (ctx) => core.executor(sequelize, ctx.transaction);
const rows = (ctx, sql, replacements = {}) => sequelize.query(sql, { replacements, type: QueryTypes.SELECT, transaction: ctx.transaction });

const listPlans = async (ctx) => {
  const ps = await rows(ctx, 'SELECT id, code, name, description, price_monthly, price_yearly, currency, tax_percent, trial_days FROM plans WHERE is_active AND is_public ORDER BY sort_order');
  const out = [];
  for (const p of ps) { const f = await plans.loadFeatures(p.id, sequelize, ctx.transaction); out.push({ ...p, limits: f.limits, groups: [...plans.allowedGroups(f)] }); }
  return out;
};

async function current(ctx) {
  const sub = await core.latestSubscription(ex(ctx), ctx.organizationId);
  if (!sub) return { status: 'none' };
  const plan = await core.getPlan(ex(ctx), sub.plan_id);
  const pending = sub.pending_plan_id ? await core.getPlan(ex(ctx), sub.pending_plan_id) : null;
  const status = core.effectiveStatus(sub);
  const openInvoices = await rows(ctx, "SELECT id, invoice_number, kind, total, currency, due_at FROM subscription_invoices WHERE status='issued' ORDER BY issued_at DESC");
  return {
    status, billingCycle: sub.billing_cycle, plan: { code: plan.code, name: plan.name }, trialEndsAt: sub.trial_ends_at,
    currentPeriodStart: sub.current_period_start, currentPeriodEnd: sub.current_period_end, graceEndsAt: sub.grace_ends_at,
    cancelAtPeriodEnd: sub.cancel_at_period_end, pendingPlan: pending ? { code: pending.code, name: pending.name } : null,
    usage: await plans.usageSummary(ctx, plan.id), openInvoices, graceDays: core.GRACE_DAYS,
  };
}

async function checkout(ctx, d) {
  const r = await core.checkout(ex(ctx), { orgId: ctx.organizationId, planCode: d.planCode, cycle: d.billingCycle, userId: ctx.userId, violationsFn: (pid) => plans.violations(ctx, pid) });
  await audit(ctx, 'checkout', 'subscription', null, null, { plan: d.planCode, cycle: d.billingCycle, scheduled: !!r.scheduled });
  return r;
}
async function cancel(ctx) {
  const sub = await core.latestSubscription(ex(ctx), ctx.organizationId, true);
  if (!sub || core.effectiveStatus(sub) !== 'active') throw unprocessable('Only an active paid subscription can be cancelled');
  await ex(ctx).run('UPDATE organization_subscriptions SET cancel_at_period_end=true, cancelled_at=now() WHERE id=:id', { id: sub.id });
  await core.addHistory(ex(ctx), { orgId: ctx.organizationId, subId: sub.id, event: 'cancel_requested', fromPlan: sub.plan_id, detail: { effective: sub.current_period_end }, actorType: 'tenant', actorId: ctx.userId });
  return { cancelAtPeriodEnd: true, effectiveAt: sub.current_period_end };
}
async function resume(ctx) {
  const sub = await core.latestSubscription(ex(ctx), ctx.organizationId, true);
  if (!sub || !sub.cancel_at_period_end || core.effectiveStatus(sub) !== 'active') throw unprocessable('Nothing to resume');
  await ex(ctx).run('UPDATE organization_subscriptions SET cancel_at_period_end=false, cancelled_at=NULL WHERE id=:id', { id: sub.id });
  await core.addHistory(ex(ctx), { orgId: ctx.organizationId, subId: sub.id, event: 'cancel_revoked', actorType: 'tenant', actorId: ctx.userId });
  return { cancelAtPeriodEnd: false };
}
async function clearScheduledDowngrade(ctx) {
  await ex(ctx).run('UPDATE organization_subscriptions SET pending_plan_id=NULL WHERE organization_id=:o AND pending_plan_id IS NOT NULL', { o: ctx.organizationId });
  return { cleared: true };
}

const listInvoices = (ctx) => rows(ctx, `SELECT i.id, i.invoice_number, i.kind, i.billing_cycle, i.period_start, i.period_end, i.list_price, i.credit_amount, i.subtotal, i.tax_percent, i.tax_amount, i.total, i.currency, i.status, i.issued_at, i.due_at, i.paid_at, p.name AS plan_name
  FROM subscription_invoices i JOIN plans p ON p.id=i.plan_id ORDER BY i.issued_at DESC LIMIT 100`);
async function getInvoice(ctx, id) {
  const [i] = await rows(ctx, `SELECT i.*, p.name AS plan_name FROM subscription_invoices i JOIN plans p ON p.id=i.plan_id WHERE i.id=:id`, { id });
  if (!i) throw notFound('Invoice not found');
  const [org] = await rows(ctx, 'SELECT name, address, city, state, pincode, email FROM organizations WHERE id=:o', { o: ctx.organizationId });
  return { ...i, billTo: org };
}
const listPayments = (ctx) => rows(ctx, `SELECT sp.id, sp.invoice_id, i.invoice_number, sp.method, sp.amount, sp.currency, sp.status, sp.failure_reason, sp.paid_at, sp.created_at
  FROM subscription_payments sp JOIN subscription_invoices i ON i.id = sp.invoice_id AND i.organization_id = sp.organization_id ORDER BY sp.created_at DESC LIMIT 100`);
async function getPayment(ctx, id) {
  const [p] = await rows(ctx, 'SELECT id, invoice_id, method, amount, currency, status, failure_reason, paid_at FROM subscription_payments WHERE id=:id', { id });
  if (!p) throw notFound('Payment not found');
  return p;
}
async function openInvoice(ctx, id) {
  // Tenants hold no table-level UPDATE on invoices, so serialize on the subscription row (column-level UPDATE) instead.
  await rows(ctx, 'SELECT id FROM organization_subscriptions WHERE organization_id=:o FOR UPDATE', { o: ctx.organizationId });
  const [inv] = await rows(ctx, 'SELECT * FROM subscription_invoices WHERE id=:id', { id });
  if (!inv) throw notFound('Invoice not found');
  if (inv.status !== 'issued') throw unprocessable(`Invoice is ${inv.status}`);
  return inv;
}

/** Online payment: amount comes from OUR invoice, never from the client. Success is decided by the signed webhook. */
async function payWithRazorpay(ctx, invoiceId) {
  if (!razorpay.isConfigured()) throw new AppError(503, 'PAYMENTS_NOT_CONFIGURED', 'Online payments are not configured');
  const inv = await openInvoice(ctx, invoiceId);
  const [live] = await rows(ctx, "SELECT id FROM subscription_payments WHERE invoice_id=:id AND status='pending_verification'", { id: invoiceId });
  if (live) throw conflict('A manual payment for this invoice is awaiting verification');
  const [existing] = await rows(ctx, "SELECT id, razorpay_order_id FROM subscription_payments WHERE invoice_id=:id AND method='razorpay' AND status='created' ORDER BY created_at DESC LIMIT 1", { id: invoiceId });
  if (existing?.razorpay_order_id) return { paymentId: existing.id, orderId: existing.razorpay_order_id, keyId: config.razorpay.keyId, amount: paise(inv.total), currency: inv.currency, invoiceNumber: inv.invoice_number };
  const order = await razorpay.createOrder({ amountPaise: paise(inv.total), currency: inv.currency, receipt: inv.invoice_number.slice(-40), notes: { invoice: inv.invoice_number, organization_id: ctx.organizationId } });
  const [pay] = await rows(ctx, "INSERT INTO subscription_payments (organization_id, invoice_id, method, amount, currency, status, razorpay_order_id, created_by) VALUES (:o,:i,'razorpay',:a,:c,'created',:ord,:u) RETURNING id",
    { o: ctx.organizationId, i: invoiceId, a: inv.total, c: inv.currency, ord: order.id, u: ctx.userId });
  await sequelize.query("INSERT INTO payment_transactions (organization_id, payment_id, gateway, type, gateway_ref, amount, status, raw) VALUES (:o,:p,'razorpay','order',:ref,:a,'created',:raw)",
    { replacements: { o: ctx.organizationId, p: pay.id, ref: order.id, a: inv.total, raw: JSON.stringify({ id: order.id, amount: order.amount, currency: order.currency }) }, transaction: ctx.transaction });
  return { paymentId: pay.id, orderId: order.id, keyId: config.razorpay.keyId, amount: paise(inv.total), currency: inv.currency, invoiceNumber: inv.invoice_number };
}

/** Manual (bank/UPI) payment: held until a Super Admin approves it. */
async function payManual(ctx, invoiceId, d) {
  const inv = await openInvoice(ctx, invoiceId);
  const [open] = await rows(ctx, "SELECT id FROM subscription_payments WHERE invoice_id=:id AND status='pending_verification'", { id: invoiceId });
  if (open) throw conflict('A payment for this invoice is already awaiting verification');
  if (String(d.amount) !== String(Number(inv.total).toFixed(2)) && Number(d.amount) !== Number(inv.total)) throw unprocessable(`Amount must equal the invoice total (${inv.total})`);
  if (new Date(d.paidOn) > new Date(Date.now() + 86400000)) throw unprocessable('Payment date cannot be in the future');
  const needProof = !!(config.cloudinary.cloudName && config.cloudinary.apiSecret);
  if (needProof && !d.proofFileId) throw unprocessable('Upload the payment proof first');
  if (d.proofFileId) {
    const [f] = await rows(ctx, "SELECT id FROM file_assets WHERE id=:id AND category='payment_proof' AND status='active'", { id: d.proofFileId });
    if (!f) throw notFound('Proof file not found');
  }
  const [pay] = await rows(ctx, "INSERT INTO subscription_payments (organization_id, invoice_id, method, amount, currency, status, created_by) VALUES (:o,:i,'manual',:a,:c,'pending_verification',:u) RETURNING id",
    { o: ctx.organizationId, i: invoiceId, a: inv.total, c: inv.currency, u: ctx.userId });
  try {
    const [req] = await rows(ctx, 'INSERT INTO manual_payment_requests (organization_id, payment_id, invoice_id, reference, amount, paid_on, proof_file_id, note, created_by) VALUES (:o,:p,:i,:ref,:a,:on,:f,:n,:u) RETURNING id, status',
      { o: ctx.organizationId, p: pay.id, i: invoiceId, ref: d.reference, a: inv.total, on: d.paidOn, f: d.proofFileId || null, n: d.note || null, u: ctx.userId });
    await audit(ctx, 'manual_payment_submitted', 'subscription_payment', pay.id, null, { invoice: inv.invoice_number });
    return { paymentId: pay.id, requestId: req.id, status: req.status };
  } catch (e) {
    if (/manual_reference_uq/.test(e.message) || e.name === 'SequelizeUniqueConstraintError') throw conflict('This transaction reference has already been submitted');
    throw e;
  }
}
const listManual = (ctx) => rows(ctx, 'SELECT id, payment_id, invoice_id, reference, amount, paid_on, status, review_note, created_at, reviewed_at FROM manual_payment_requests ORDER BY created_at DESC LIMIT 100');
const organization = async (ctx) => (await rows(ctx, 'SELECT id, name, status FROM organizations WHERE id=:o', { o: ctx.organizationId }))[0];
const PROOF_MAX_BYTES = 5 * 1024 * 1024;
const proofFolder = (ctx) => `hms/${ctx.organizationId}/payment_proof`;
/** Signed params so the browser can upload ONE proof file straight to the tenant's own Cloudinary folder. */
const proofSignature = async (ctx) => cloudinary.uploadSignature({ folder: proofFolder(ctx), maxBytes: PROOF_MAX_BYTES });
/** Register an uploaded proof. Trusts nothing from the client except what Cloudinary's signature vouches for. */
async function registerProof(ctx, d) {
  if (!cloudinary.isConfigured()) throw new AppError(503, 'FILES_NOT_CONFIGURED', 'File uploads are not configured');
  if (!d.publicId.startsWith(proofFolder(ctx) + '/')) throw new AppError(403, 'FORBIDDEN', 'File does not belong to your organization');
  if (!cloudinary.verifyUploadResult(d)) throw new AppError(400, 'BAD_SIGNATURE', 'Upload signature is invalid');
  if (d.bytes > PROOF_MAX_BYTES) throw unprocessable('Proof file is too large (max 5 MB)');
  if (!['jpg', 'jpeg', 'png', 'pdf', 'webp'].includes(String(d.format).toLowerCase())) throw unprocessable('Proof must be an image or PDF');
  try {
    const [f] = await rows(ctx, "INSERT INTO file_assets (organization_id, category, public_id, resource_type, delivery_type, format, bytes, original_filename, uploaded_by) VALUES (:o,'payment_proof',:pid,:rt,'authenticated',:fmt,:b,:name,:u) RETURNING id",
      { o: ctx.organizationId, pid: d.publicId, rt: d.resourceType, fmt: String(d.format).toLowerCase(), b: d.bytes, name: (d.originalFilename || '').slice(0, 255) || null, u: ctx.userId });
    return { fileId: f.id };
  } catch (e) { if (e.name === 'SequelizeUniqueConstraintError') throw conflict('This file is already registered'); throw e; }
}
const history = (ctx) => rows(ctx, 'SELECT event, from_status, to_status, detail, actor_type, created_at FROM subscription_history ORDER BY created_at DESC LIMIT 100');
module.exports = { listPlans, current, checkout, cancel, resume, clearScheduledDowngrade, listInvoices, getInvoice, listPayments, getPayment, payWithRazorpay, payManual, listManual, history, organization, proofSignature, registerProof };
