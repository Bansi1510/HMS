// Razorpay REST client (no SDK). All calls go through module.exports so tests can mock them.
const crypto = require('crypto');
const config = require('../../config');
const { AppError } = require('../../utils/lib/errors');

const isConfigured = () => !!(config.razorpay.keyId && config.razorpay.keySecret);
const auth = () =>
  'Basic ' +
  Buffer.from(`${config.razorpay.keyId}:${config.razorpay.keySecret}`).toString('base64');

async function call(path, init = {}) {
  if (!isConfigured())
    throw new AppError(503, 'PAYMENTS_NOT_CONFIGURED', 'Online payments are not configured');
  const res = await fetch('https://api.razorpay.com/v1' + path, {
    ...init,
    headers: { Authorization: auth(), 'Content-Type': 'application/json' },
    signal: AbortSignal.timeout(15000),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok)
    throw new AppError(502, 'PAYMENT_GATEWAY_ERROR', 'Payment gateway error', {
      status: res.status,
    });
  return body;
}
module.exports = {
  isConfigured,
  /** amount in paise (integer). */
  createOrder: ({ amountPaise, currency = 'INR', receipt, notes }) =>
    call('/orders', {
      method: 'POST',
      body: JSON.stringify({ amount: amountPaise, currency, receipt, notes }),
    }),
  fetchOrderPayments: (orderId) => call(`/orders/${encodeURIComponent(orderId)}/payments`),
  /** Webhook authenticity: HMAC-SHA256 of the RAW body with the webhook secret (constant-time compare). */
  verifyWebhookSignature(rawBody, signature, secret = config.razorpay.webhookSecret) {
    if (!secret || !signature || !rawBody) return false;
    const expected = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
    const a = Buffer.from(expected);
    const b = Buffer.from(String(signature));
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  },
};
