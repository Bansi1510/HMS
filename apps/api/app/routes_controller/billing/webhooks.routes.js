const router = require('express').Router();
const asyncHandler = require('../../../utils/lib/asyncHandler');
const { processRazorpayWebhook } = require('./payments.platform');
const { platformDb } = require('../../db/platform');
const { AppError } = require('../../../utils/lib/errors');

// Public endpoint: authenticity = HMAC signature over the RAW body (captured by express.json `verify`).
router.post(
  '/razorpay',
  asyncHandler(async (req, res) => {
    if (!platformDb) throw new AppError(503, 'PLATFORM_DISABLED', 'Not configured');
    const r = await processRazorpayWebhook({
      rawBody: req.rawBody,
      signature: req.headers['x-razorpay-signature'],
      eventId: req.headers['x-razorpay-event-id'],
    });
    res.status(200).json({ success: true, data: r });
  }),
);
module.exports = router;
