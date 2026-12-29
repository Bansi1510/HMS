// Money-affecting operations. These run ONLY on the platform connection (hms_platform): webhook, reconciliation
// and manual-payment review. Tenants can request payments but can never mark one as succeeded.
const { platformDb } = require('../../db/platform');
const core = require('./billing.core');
const { D, paise, str } = require('./money');
const { AppError, notFound, unprocessable } = require('../../../utils/lib/errors');
const razorpay = require('../../helpers/razorpay');

const inTx = (fn) => platformDb.transaction((t) => fn(core.executor(platformDb, t)));
const txRecord = (ex, { orgId, paymentId, gateway, type, ref, amount, status, raw }) =>
  ex.run('INSERT INTO payment_transactions (organization_id, payment_id, gateway, type, gateway_ref, amount, status, raw) VALUES (:orgId,:paymentId,:gateway,:type,:ref,:amount,:status,:raw)',
    { orgId, paymentId: paymentId || null, gateway, type, ref: ref || null, amount: amount ?? null, status: status || null, raw: raw ? JSON.stringify(raw) : null });

/** A gateway reports a captured payment for an order. Validates amount/currency against OUR invoice before activating. */
async function handleCaptured(ex, p) {
  const [pay] = await ex.q('SELECT * FROM subscription_payments WHERE razorpay_order_id=:o FOR UPDATE', { o: p.order_id });
  if (!pay) return 'ignored';
  if (pay.status === 'succeeded') return 'processed';
  const [inv] = await ex.q('SELECT * FROM subscription_invoices WHERE id=:id', { id: pay.invoice_id });
  const amountOk = Number.isInteger(p.amount) && p.amount === paise(pay.amount) && p.currency === pay.currency && D(pay.amount).eq(D(inv.total));
  if (!amountOk) {
    await ex.run("UPDATE subscription_payments SET status='mismatch', razorpay_payment_id=:pid, failure_reason='amount or currency mismatch' WHERE id=:id", { pid: p.id, id: pay.id });
    await txRecord(ex, { orgId: pay.organization_id, paymentId: pay.id, gateway: 'razorpay', type: 'payment', ref: p.id, amount: D(p.amount).div(100).toFixed(2), status: 'mismatch', raw: p });
    return 'processed';
  }
  await ex.run("UPDATE subscription_payments SET status='succeeded', razorpay_payment_id=:pid, paid_at=now(), failure_reason=NULL WHERE id=:id", { pid: p.id, id: pay.id });
  await txRecord(ex, { orgId: pay.organization_id, paymentId: pay.id, gateway: 'razorpay', type: 'payment', ref: p.id, amount: pay.amount, status: 'captured', raw: p });
  await core.applyPaidInvoice(ex, pay.invoice_id, { actorType: 'system' });
  return 'processed';
}
async function handleFailed(ex, p) {
  const [pay] = await ex.q('SELECT * FROM subscription_payments WHERE razorpay_order_id=:o FOR UPDATE', { o: p.order_id });
  if (!pay) return 'ignored';
  if (pay.status === 'created') {
    // A retry on the same order can still succeed later, so a failure only annotates; it never blocks a later capture.
    await ex.run('UPDATE subscription_payments SET failure_reason=:r WHERE id=:id', { r: String(p.error_description || p.error_code || 'payment failed').slice(0, 200), id: pay.id });
    await txRecord(ex, { orgId: pay.organization_id, paymentId: pay.id, gateway: 'razorpay', type: 'payment', ref: p.id, amount: D(p.amount || 0).div(100).toFixed(2), status: 'failed', raw: p });
  }
  return 'processed';
}

/**
 * Entry point for POST /webhooks/razorpay. `rawBody` must be the exact bytes Razorpay signed.
 * Idempotent: (provider, event_id) is unique; replays are acknowledged without reprocessing.
 */
async function processRazorpayWebhook({ rawBody, signature, eventId }) {
  if (!razorpay.verifyWebhookSignature(rawBody, signature)) throw new AppError(400, 'BAD_SIGNATURE', 'Invalid signature');
  let event; try { event = JSON.parse(rawBody.toString('utf8')); } catch { throw new AppError(400, 'BAD_PAYLOAD', 'Malformed payload'); }
  const id = String(eventId || event.id || require('crypto').createHash('sha256').update(rawBody).digest('hex')).slice(0, 100);
  const type = String(event.event || '').slice(0, 60);

  const [row] = await platformDb.query(
    "INSERT INTO webhook_events (provider, event_id, event_type, payload) VALUES ('razorpay', :id, :type, :payload) ON CONFLICT (provider, event_id) DO NOTHING RETURNING id",
    { replacements: { id, type, payload: rawBody.toString('utf8') }, type: 'SELECT' });
  if (!row) {
    const [prev] = await platformDb.query("SELECT status FROM webhook_events WHERE provider='razorpay' AND event_id=:id", { replacements: { id }, type: 'SELECT' });
    if (prev.status !== 'failed') return { duplicate: true };
  }
  try {
    const result = await inTx(async (ex) => {
      const pay = event.payload?.payment?.entity;
      if ((type === 'payment.captured' || type === 'order.paid') && (pay || event.payload?.order?.entity)) {
        const p = pay || { ...event.payload.order.entity, order_id: event.payload.order.entity.id, id: null };
        if (!p.id) { // order.paid without payment detail: wait for payment.captured
          return 'ignored';
        }
        return handleCaptured(ex, p);
      }
      if (type === 'payment.failed' && pay) return handleFailed(ex, pay);
      if (type.startsWith('refund.') && event.payload?.refund?.entity) {
        const r = event.payload.refund.entity;
        const [pay2] = await ex.q('SELECT organization_id, id FROM subscription_payments WHERE razorpay_payment_id=:p', { p: r.payment_id });
        if (pay2) await txRecord(ex, { orgId: pay2.organization_id, paymentId: pay2.id, gateway: 'razorpay', type: 'refund', ref: r.id, amount: D(r.amount || 0).div(100).toFixed(2), status: r.status, raw: r });
        return pay2 ? 'processed' : 'ignored';
      }
      return 'ignored';
    });
    await platformDb.query("UPDATE webhook_events SET status=:s, processed_at=now(), attempts=attempts+1, error=NULL WHERE provider='razorpay' AND event_id=:id", { replacements: { s: result, id } });
    return { status: result };
  } catch (e) {
    await platformDb.query("UPDATE webhook_events SET status='failed', attempts=attempts+1, error=:err WHERE provider='razorpay' AND event_id=:id", { replacements: { err: String(e.message).slice(0, 300), id } });
    throw e; // 5xx => Razorpay retries
  }
}

/** Safety net for missed webhooks: ask Razorpay about orders still 'created' after 15 minutes. */
async function reconcileRazorpay({ olderThanMinutes = 15 } = {}) {
  if (!razorpay.isConfigured()) return { checked: 0, applied: 0 };
  const pending = await platformDb.query("SELECT razorpay_order_id FROM subscription_payments WHERE method='razorpay' AND status='created' AND razorpay_order_id IS NOT NULL AND created_at < now() - make_interval(mins => :m)",
    { replacements: { m: olderThanMinutes }, type: 'SELECT' });
  let applied = 0;
  for (const { razorpay_order_id: orderId } of pending) {
    const res = await razorpay.fetchOrderPayments(orderId);
    const captured = (res.items || []).find((x) => x.status === 'captured');
    if (captured) { await inTx((ex) => handleCaptured(ex, { ...captured, order_id: orderId })); applied++; }
  }
  return { checked: pending.length, applied };
}

// ---------------- manual payments (Super Admin review) ----------------
async function listManual({ status = 'pending', page = 1, limit = 20 }) {
  const lim = Math.min(Math.max(Number(limit) || 20, 1), 100);
  const rows = await platformDb.query(`SELECT r.id, r.organization_id, o.name AS organization_name, r.reference, r.amount, r.paid_on, r.note, r.status, r.proof_file_id, r.created_at, r.reviewed_at, r.review_note,
      i.invoice_number, i.total AS invoice_total, p.name AS plan_name
    FROM manual_payment_requests r JOIN organizations o ON o.id=r.organization_id JOIN subscription_invoices i ON i.id=r.invoice_id JOIN plans p ON p.id=i.plan_id
    WHERE (:status::text IS NULL OR r.status=:status) ORDER BY r.created_at DESC LIMIT :lim OFFSET :off`,
  { replacements: { status: ['pending', 'approved', 'rejected'].includes(status) ? status : null, lim, off: (Math.max(Number(page) || 1, 1) - 1) * lim }, type: 'SELECT' });
  return rows;
}
async function reviewManual(adminId, requestId, decision, note) {
  return inTx(async (ex) => {
    const [r] = await ex.q('SELECT * FROM manual_payment_requests WHERE id=:id FOR UPDATE', { id: requestId });
    if (!r) throw notFound('Request not found');
    if (r.status !== 'pending') throw unprocessable(`Request already ${r.status}`);
    if (decision === 'approve') {
      const [inv] = await ex.q('SELECT status, total FROM subscription_invoices WHERE id=:id FOR UPDATE', { id: r.invoice_id });
      if (inv.status !== 'issued') throw unprocessable(`Invoice is ${inv.status}; cannot approve`);
      if (!D(inv.total).eq(D(r.amount))) throw unprocessable('Paid amount does not match the invoice total');
      await ex.run("UPDATE subscription_payments SET status='succeeded', paid_at=now() WHERE id=:id", { id: r.payment_id });
      await ex.run("UPDATE manual_payment_requests SET status='approved', reviewed_by=:a, reviewed_at=now(), review_note=:n WHERE id=:id", { a: adminId, n: note || null, id: r.id });
      await txRecord(ex, { orgId: r.organization_id, paymentId: r.payment_id, gateway: 'manual', type: 'manual', ref: r.reference, amount: r.amount, status: 'approved', raw: { approvedBy: adminId } });
      await core.applyPaidInvoice(ex, r.invoice_id, { actorType: 'platform', actorId: adminId });
    } else {
      await ex.run("UPDATE subscription_payments SET status='rejected', failure_reason=:n WHERE id=:id", { n: String(note || 'rejected').slice(0, 200), id: r.payment_id });
      await ex.run("UPDATE manual_payment_requests SET status='rejected', reviewed_by=:a, reviewed_at=now(), review_note=:n WHERE id=:id", { a: adminId, n: note || null, id: r.id });
      await txRecord(ex, { orgId: r.organization_id, paymentId: r.payment_id, gateway: 'manual', type: 'manual', ref: r.reference, amount: r.amount, status: 'rejected', raw: { rejectedBy: adminId, note } });
    }
    return { id: r.id, status: decision === 'approve' ? 'approved' : 'rejected', organizationId: r.organization_id };
  });
}
const runLifecycle = (now) => inTx((ex) => core.runLifecycle(ex, now));
module.exports = { processRazorpayWebhook, reconcileRazorpay, listManual, reviewManual, runLifecycle, handleCaptured, inTx, str };
