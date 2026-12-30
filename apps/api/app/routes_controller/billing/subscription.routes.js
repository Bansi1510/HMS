const router = require('express').Router();
const { z } = require('zod');
const asyncHandler = require('../../../utils/lib/asyncHandler');
const validate = require('../../middlewares/validate');
const authenticate = require('../../middlewares/authenticate');
const tenantContext = require('../../middlewares/tenantContext');
const requirePermission = require('../../middlewares/requirePermission');
const { withTenant } = require('../../db/tenant');
const svc = require('./subscription.service');

const uuid = z.string().uuid();
const idp = z.object({ id: uuid });
const h = (fn, status = 200) =>
  asyncHandler(async (req, res) => {
    const data = await withTenant(req.tenant, (ctx) => fn(req, ctx));
    res.status(status).json({ success: true, data });
  });
const S = {
  checkout: z
    .object({
      planCode: z.string().trim().min(1).max(40),
      billingCycle: z.enum(['monthly', 'yearly']),
    })
    .strict(),
  proof: z
    .object({
      publicId: z.string().min(10).max(300),
      version: z.coerce.number().int().positive(),
      signature: z.string().length(40),
      resourceType: z.enum(['image', 'raw']),
      bytes: z.coerce.number().int().min(1),
      format: z.string().min(2).max(10),
      originalFilename: z.string().max(255).optional(),
    })
    .strict(),
  manual: z
    .object({
      reference: z.string().trim().min(6).max(100),
      amount: z.coerce.number().positive(),
      paidOn: z.coerce.date(),
      proofFileId: uuid.optional(),
      note: z.string().trim().max(300).optional(),
    })
    .strict(),
};
router.use(authenticate, tenantContext);
router.get(
  '/plans',
  requirePermission('subscription.view'),
  h((_r, c) => svc.listPlans(c)),
);
router.get(
  '/',
  requirePermission('subscription.view'),
  h((_r, c) => svc.current(c)),
);
router.get(
  '/organization',
  requirePermission('subscription.view'),
  h((_r, c) => svc.organization(c)),
);
router.get(
  '/history',
  requirePermission('subscription.view'),
  h((_r, c) => svc.history(c)),
);
router.post(
  '/checkout',
  validate(S.checkout),
  requirePermission('subscription.add'),
  h((r, c) => svc.checkout(c, r.body), 201),
);
router.post(
  '/cancel',
  requirePermission('subscription.cancel'),
  h((_r, c) => svc.cancel(c)),
);
router.post(
  '/resume',
  requirePermission('subscription.edit'),
  h((_r, c) => svc.resume(c)),
);
router.post(
  '/downgrade/clear',
  requirePermission('subscription.edit'),
  h((_r, c) => svc.clearScheduledDowngrade(c)),
);
router.get(
  '/invoices',
  requirePermission('subscription_invoice.view'),
  h((_r, c) => svc.listInvoices(c)),
);
router.get(
  '/invoices/:id',
  validate(idp, 'params'),
  requirePermission('subscription_invoice.view'),
  h((r, c) => svc.getInvoice(c, r.params.id)),
);
router.get(
  '/payments',
  requirePermission('subscription_payment.view'),
  h((_r, c) => svc.listPayments(c)),
);
router.get(
  '/payments/:id',
  validate(idp, 'params'),
  requirePermission('subscription_payment.view'),
  h((r, c) => svc.getPayment(c, r.params.id)),
);
router.post(
  '/invoices/:id/pay/razorpay',
  validate(idp, 'params'),
  requirePermission('subscription_payment.add'),
  h((r, c) => svc.payWithRazorpay(c, r.params.id), 201),
);
router.post(
  '/invoices/:id/pay/manual',
  validate(idp, 'params'),
  validate(S.manual),
  requirePermission('subscription_payment.add'),
  h((r, c) => svc.payManual(c, r.params.id, r.body), 201),
);
router.post(
  '/proof/signature',
  requirePermission('subscription_payment.add'),
  h((_r, c) => svc.proofSignature(c)),
);
router.post(
  '/proof',
  validate(S.proof),
  requirePermission('subscription_payment.add'),
  h((r, c) => svc.registerProof(c, r.body), 201),
);
router.get(
  '/manual-requests',
  requirePermission('subscription_payment.view'),
  h((_r, c) => svc.listManual(c)),
);
module.exports = router;
