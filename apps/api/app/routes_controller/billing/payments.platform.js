// Money-affecting operations. These run ONLY on the platform connection (hms_platform): webhook, reconciliation
// and manual-payment review. Tenants can request payments but can never mark one as succeeded. Sequelize models only.
const { Op } = require('sequelize');
const { platformDb, P } = require('../../db/platform');
const core = require('./billing.core');
const { D, paise, str } = require('./money');
const { AppError, notFound, unprocessable } = require('../../../utils/lib/errors');
const razorpay = require('../../helpers/razorpay');
const { snake } = require('../../helpers/rowify');

const inTx = (fn) => platformDb.transaction((t) => fn(core.executor(platformDb, t)));
const txRecord = (ex, { orgId, paymentId, gateway, type, ref, amount, status, raw }) =>
  ex.M.PaymentTransaction.create(
    {
      organizationId: orgId,
      paymentId: paymentId || null,
      gateway,
      type,
      gatewayRef: ref || null,
      amount: amount ?? null,
      status: status || null,
      raw: raw || null,
    },
    ex.t,
  );

/** A gateway reports a captured payment for an order. Validates amount/currency against OUR invoice before activating. */
async function handleCaptured(ex, p) {
  const payRow = await ex.M.SubscriptionPayment.findOne({
    where: { razorpayOrderId: p.order_id },
    ...ex.lock,
  });
  if (!payRow) return 'ignored';
  const pay = snake(payRow);
  if (pay.status === 'succeeded') return 'processed';
  const inv = snake(await ex.M.SubscriptionInvoice.findByPk(pay.invoice_id, ex.t));
  const amountOk =
    Number.isInteger(p.amount) &&
    p.amount === paise(pay.amount) &&
    p.currency === pay.currency &&
    D(pay.amount).eq(D(inv.total));
  if (!amountOk) {
    await payRow.update(
      { status: 'mismatch', razorpayPaymentId: p.id, failureReason: 'amount or currency mismatch' },
      ex.t,
    );
    await txRecord(ex, {
      orgId: pay.organization_id,
      paymentId: pay.id,
      gateway: 'razorpay',
      type: 'payment',
      ref: p.id,
      amount: D(p.amount).div(100).toFixed(2),
      status: 'mismatch',
      raw: p,
    });
    return 'processed';
  }
  await payRow.update(
    { status: 'succeeded', razorpayPaymentId: p.id, paidAt: new Date(), failureReason: null },
    ex.t,
  );
  await txRecord(ex, {
    orgId: pay.organization_id,
    paymentId: pay.id,
    gateway: 'razorpay',
    type: 'payment',
    ref: p.id,
    amount: pay.amount,
    status: 'captured',
    raw: p,
  });
  await core.applyPaidInvoice(ex, pay.invoice_id, { actorType: 'system' });
  return 'processed';
}
async function handleFailed(ex, p) {
  const payRow = await ex.M.SubscriptionPayment.findOne({
    where: { razorpayOrderId: p.order_id },
    ...ex.lock,
  });
  if (!payRow) return 'ignored';
  if (payRow.status === 'created') {
    // A retry on the same order can still succeed later, so a failure only annotates; it never blocks a later capture.
    await payRow.update(
      {
        failureReason: String(p.error_description || p.error_code || 'payment failed').slice(
          0,
          200,
        ),
      },
      ex.t,
    );
    await txRecord(ex, {
      orgId: payRow.organizationId,
      paymentId: payRow.id,
      gateway: 'razorpay',
      type: 'payment',
      ref: p.id,
      amount: D(p.amount || 0)
        .div(100)
        .toFixed(2),
      status: 'failed',
      raw: p,
    });
  }
  return 'processed';
}

/**
 * Entry point for POST /webhooks/razorpay. `rawBody` must be the exact bytes Razorpay signed.
 * Idempotent: (provider, event_id) is unique; replays are acknowledged without reprocessing.
 */
async function processRazorpayWebhook({ rawBody, signature, eventId }) {
  if (!razorpay.verifyWebhookSignature(rawBody, signature))
    throw new AppError(400, 'BAD_SIGNATURE', 'Invalid signature');
  let event;
  try {
    event = JSON.parse(rawBody.toString('utf8'));
  } catch {
    throw new AppError(400, 'BAD_PAYLOAD', 'Malformed payload');
  }
  const id = String(
    eventId || event.id || require('crypto').createHash('sha256').update(rawBody).digest('hex'),
  ).slice(0, 100);
  const type = String(event.event || '').slice(0, 60);

  const { WebhookEvent } = P;
  const [row, created] = await WebhookEvent.findOrCreate({
    where: { provider: 'razorpay', eventId: id },
    defaults: { eventType: type, payload: JSON.parse(rawBody.toString('utf8')) },
  });
  if (!created && row.status !== 'failed') return { duplicate: true };
  try {
    const result = await inTx(async (ex) => {
      const pay = event.payload?.payment?.entity;
      if (
        (type === 'payment.captured' || type === 'order.paid') &&
        (pay || event.payload?.order?.entity)
      ) {
        const p = pay || {
          ...event.payload.order.entity,
          order_id: event.payload.order.entity.id,
          id: null,
        };
        if (!p.id) return 'ignored'; // order.paid without payment detail: wait for payment.captured
        return handleCaptured(ex, p);
      }
      if (type === 'payment.failed' && pay) return handleFailed(ex, pay);
      if (type.startsWith('refund.') && event.payload?.refund?.entity) {
        const r = event.payload.refund.entity;
        const pay2 = await ex.M.SubscriptionPayment.findOne({
          where: { razorpayPaymentId: r.payment_id },
          attributes: ['organizationId', 'id'],
          ...ex.t,
        });
        if (pay2)
          await txRecord(ex, {
            orgId: pay2.organizationId,
            paymentId: pay2.id,
            gateway: 'razorpay',
            type: 'refund',
            ref: r.id,
            amount: D(r.amount || 0)
              .div(100)
              .toFixed(2),
            status: r.status,
            raw: r,
          });
        return pay2 ? 'processed' : 'ignored';
      }
      return 'ignored';
    });
    await WebhookEvent.increment({ attempts: 1 }, { where: { provider: 'razorpay', eventId: id } });
    await WebhookEvent.update(
      { status: result, processedAt: new Date(), error: null },
      { where: { provider: 'razorpay', eventId: id } },
    );
    return { status: result };
  } catch (e) {
    await WebhookEvent.increment({ attempts: 1 }, { where: { provider: 'razorpay', eventId: id } });
    await WebhookEvent.update(
      { status: 'failed', error: String(e.message).slice(0, 300) },
      { where: { provider: 'razorpay', eventId: id } },
    );
    throw e; // 5xx => Razorpay retries
  }
}

/** Safety net for missed webhooks: ask Razorpay about orders still 'created' after 15 minutes. */
async function reconcileRazorpay({ olderThanMinutes = 15 } = {}) {
  if (!razorpay.isConfigured()) return { checked: 0, applied: 0 };
  const cutoff = new Date(Date.now() - olderThanMinutes * 60000);
  const pending = await P.SubscriptionPayment.findAll({
    where: {
      method: 'razorpay',
      status: 'created',
      razorpayOrderId: { [Op.ne]: null },
      created_at: { [Op.lt]: cutoff },
    },
    attributes: ['razorpayOrderId'],
  });
  let applied = 0;
  for (const { razorpayOrderId: orderId } of pending) {
    const res = await razorpay.fetchOrderPayments(orderId);
    const captured = (res.items || []).find((x) => x.status === 'captured');
    if (captured) {
      await inTx((ex) => handleCaptured(ex, { ...captured, order_id: orderId }));
      applied++;
    }
  }
  return { checked: pending.length, applied };
}

// ---------------- manual payments (Super Admin review) ----------------
async function listManual({ status = 'pending', page = 1, limit = 20 }) {
  const lim = Math.min(Math.max(Number(limit) || 20, 1), 100);
  const rows = await P.ManualPaymentRequest.findAll({
    where: ['pending', 'approved', 'rejected'].includes(status) ? { status } : {},
    include: [
      { model: P.Organization, as: 'organization', attributes: ['name'], paranoid: false },
      {
        model: P.SubscriptionInvoice,
        as: 'invoice',
        attributes: ['invoiceNumber', 'total'],
        include: [{ model: P.Plan, as: 'plan', attributes: ['name'] }],
      },
    ],
    order: [['created_at', 'DESC']],
    limit: lim,
    offset: (Math.max(Number(page) || 1, 1) - 1) * lim,
  });
  return rows.map((r) => ({
    id: r.id,
    organization_id: r.organizationId,
    organization_name: r.organization?.name,
    reference: r.reference,
    amount: r.amount,
    paid_on: r.paidOn,
    note: r.note,
    status: r.status,
    proof_file_id: r.proofFileId,
    created_at: r.created_at,
    reviewed_at: r.reviewedAt,
    review_note: r.reviewNote,
    invoice_number: r.invoice?.invoiceNumber,
    invoice_total: r.invoice?.total,
    plan_name: r.invoice?.plan?.name,
  }));
}
async function reviewManual(adminId, requestId, decision, note) {
  return inTx(async (ex) => {
    const r = await ex.M.ManualPaymentRequest.findOne({ where: { id: requestId }, ...ex.lock });
    if (!r) throw notFound('Request not found');
    if (r.status !== 'pending') throw unprocessable(`Request already ${r.status}`);
    if (decision === 'approve') {
      const inv = await ex.M.SubscriptionInvoice.findOne({
        where: { id: r.invoiceId },
        attributes: ['status', 'total'],
        ...ex.lock,
      });
      if (inv.status !== 'issued') throw unprocessable(`Invoice is ${inv.status}; cannot approve`);
      if (!D(inv.total).eq(D(r.amount)))
        throw unprocessable('Paid amount does not match the invoice total');
      await ex.M.SubscriptionPayment.update(
        { status: 'succeeded', paidAt: new Date() },
        { where: { id: r.paymentId }, ...ex.t },
      );
      await r.update(
        {
          status: 'approved',
          reviewedBy: adminId,
          reviewedAt: new Date(),
          reviewNote: note || null,
        },
        ex.t,
      );
      await txRecord(ex, {
        orgId: r.organizationId,
        paymentId: r.paymentId,
        gateway: 'manual',
        type: 'manual',
        ref: r.reference,
        amount: r.amount,
        status: 'approved',
        raw: { approvedBy: adminId },
      });
      await core.applyPaidInvoice(ex, r.invoiceId, { actorType: 'platform', actorId: adminId });
    } else {
      await ex.M.SubscriptionPayment.update(
        { status: 'rejected', failureReason: String(note || 'rejected').slice(0, 200) },
        { where: { id: r.paymentId }, ...ex.t },
      );
      await r.update(
        {
          status: 'rejected',
          reviewedBy: adminId,
          reviewedAt: new Date(),
          reviewNote: note || null,
        },
        ex.t,
      );
      await txRecord(ex, {
        orgId: r.organizationId,
        paymentId: r.paymentId,
        gateway: 'manual',
        type: 'manual',
        ref: r.reference,
        amount: r.amount,
        status: 'rejected',
        raw: { rejectedBy: adminId, note },
      });
    }
    return {
      id: r.id,
      status: decision === 'approve' ? 'approved' : 'rejected',
      organizationId: r.organizationId,
    };
  });
}
const runLifecycle = (now) => inTx((ex) => core.runLifecycle(ex, now));
module.exports = {
  processRazorpayWebhook,
  reconcileRazorpay,
  listManual,
  reviewManual,
  runLifecycle,
  handleCaptured,
  inTx,
  str,
};
