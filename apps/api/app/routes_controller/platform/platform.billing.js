// Super Admin billing routes: plans, subscriptions, invoices, payments, manual-payment review. Sequelize models (platform connection).
const router = require('express').Router();
const { z } = require('zod');
const asyncHandler = require('../../../utils/lib/asyncHandler');
const validate = require('../../middlewares/validate');
const { platformDb, P } = require('../../db/platform');
const pa = require('./platform.auth');
const payments = require('../billing/payments.platform');
const core = require('../billing/billing.core');
const planSvc = require('../billing/plan.service');
const { addDays } = require('../billing/periods');
const { snake, pick } = require('../../helpers/rowify');
const { LIMIT_KEYS, GROUPS } = require('@hms/shared');
const { notFound, conflict, unprocessable } = require('../../../utils/lib/errors');

const ok = (res, data) => res.json({ success: true, data });
const uuid = z.string().uuid();
const idp = z.object({ id: uuid });
const audit = (req, action, extra) =>
  pa.audit({ adminId: req.platform.adminId, action, ip: req.ip, requestId: req.id, ...extra });
const money = z.coerce
  .number()
  .min(0)
  .max(10_000_000)
  .transform((n) => n.toFixed(2));
const optionalGroups = GROUPS.map((g) => g.code).filter(
  (c) =>
    ![
      'dashboard',
      'administration',
      'subscription',
      'infrastructure',
      'students',
      'allocation',
      'finance',
      'attendance',
      'reports',
      'master',
      'settings',
    ].includes(c),
);
const orgName = [
  {
    model: P.Organization,
    as: 'organization',
    required: true,
    attributes: ['name'],
    paranoid: false,
  },
];

// ---------------- plans & features ----------------
router.get(
  '/plans',
  asyncHandler(async (_req, res) => {
    const plans = await P.Plan.findAll({
      include: [{ model: P.PlanFeature, as: 'features' }],
      order: [['sort_order', 'ASC']],
    });
    ok(
      res,
      plans.map((p) => ({
        ...snake(p),
        features: p.features.map((f) => ({
          key: f.featureKey,
          kind: f.kind,
          value: f.kind === 'flag' ? f.boolValue : f.intValue,
        })),
      })),
    );
  }),
);
const planBody = z
  .object({
    code: z
      .string()
      .trim()
      .regex(/^[a-z][a-z0-9_-]{1,39}$/),
    name: z.string().trim().min(1).max(100),
    description: z.string().max(500).optional(),
    priceMonthly: money,
    priceYearly: money,
    taxPercent: z.coerce.number().min(0).max(100).default(18),
    trialDays: z.coerce.number().int().min(0).max(365).default(0),
    isPublic: z.boolean().default(true),
    sortOrder: z.coerce.number().int().default(100),
  })
  .strict();
router.post(
  '/plans',
  pa.requireSuperAdmin,
  validate(planBody),
  asyncHandler(async (req, res) => {
    try {
      const p = await P.Plan.create({ ...req.body, description: req.body.description ?? null });
      await audit(req, 'plan.create', {
        targetType: 'plan',
        targetId: p.id,
        detail: { code: p.code },
      });
      ok(res, snake(p));
    } catch (e) {
      if (e.name === 'SequelizeUniqueConstraintError') throw conflict('Plan code already exists');
      throw e;
    }
  }),
);
const planPatch = planBody
  .omit({ code: true })
  .extend({ isActive: z.boolean() })
  .partial()
  .strict();
router.patch(
  '/plans/:id',
  validate(idp, 'params'),
  pa.requireSuperAdmin,
  validate(planPatch),
  asyncHandler(async (req, res) => {
    if (!Object.keys(req.body).length) throw unprocessable('Nothing to update');
    const p = await P.Plan.findByPk(req.params.id);
    if (!p) throw notFound('Plan not found');
    await p.update(req.body);
    planSvc.clearPlanCache();
    await audit(req, 'plan.update', { targetType: 'plan', targetId: p.id, detail: req.body });
    ok(res, snake(p));
  }),
);
// Replace a plan's feature set. Limits: integer or null (= unlimited). Flags: group.<code> booleans.
const featuresBody = z
  .object({
    limits: z.record(z.enum(LIMIT_KEYS), z.number().int().min(0).nullable()),
    groups: z.record(z.enum(optionalGroups), z.boolean()),
  })
  .strict();
router.put(
  '/plans/:id/features',
  validate(idp, 'params'),
  pa.requireSuperAdmin,
  validate(featuresBody),
  asyncHandler(async (req, res) => {
    const p = await P.Plan.findByPk(req.params.id);
    if (!p) throw notFound('Plan not found');
    await platformDb.transaction(async (transaction) => {
      await P.PlanFeature.destroy({ where: { planId: p.id }, transaction });
      const rows = [
        ...Object.entries(req.body.limits).map(([k, v]) => ({
          planId: p.id,
          featureKey: k,
          kind: 'limit',
          intValue: v,
        })),
        ...Object.entries(req.body.groups).map(([g, v]) => ({
          planId: p.id,
          featureKey: `group.${g}`,
          kind: 'flag',
          boolValue: v,
        })),
      ];
      if (rows.length) await P.PlanFeature.bulkCreate(rows, { transaction });
      await P.Plan.update({ sortOrder: p.sortOrder }, { where: { id: p.id }, transaction }); // touches updated_at: invalidates tenants' cached permission sets
    });
    planSvc.clearPlanCache();
    await audit(req, 'plan.features', { targetType: 'plan', targetId: p.id, detail: req.body });
    ok(res, { updated: true });
  }),
);

// ---------------- subscriptions / invoices / payments ----------------
router.get(
  '/subscriptions',
  asyncHandler(async (req, res) => {
    const lim = Math.min(Number(req.query.limit) || 20, 100);
    const where = ['trialing', 'active', 'past_due', 'expired', 'cancelled'].includes(
      req.query.status,
    )
      ? { status: req.query.status }
      : {};
    const rows = await P.OrganizationSubscription.findAll({
      where,
      order: [['updated_at', 'DESC']],
      limit: lim,
      offset: (Math.max(Number(req.query.page) || 1, 1) - 1) * lim,
      include: [...orgName, { model: P.Plan, as: 'plan', required: true, attributes: ['name'] }],
    });
    ok(
      res,
      rows.map((s) => ({
        id: s.id,
        organization_id: s.organizationId,
        organization_name: s.organization.name,
        plan_name: s.plan.name,
        status: s.status,
        billing_cycle: s.billingCycle,
        trial_ends_at: s.trialEndsAt,
        current_period_end: s.currentPeriodEnd,
        cancel_at_period_end: s.cancelAtPeriodEnd,
      })),
    );
  }),
);
router.get(
  '/organizations/:id/billing',
  validate(idp, 'params'),
  asyncHandler(async (req, res) => {
    const subRow = await P.OrganizationSubscription.findOne({
      where: { organizationId: req.params.id },
      include: [{ model: P.Plan, as: 'plan', attributes: ['name'] }],
      order: [['created_at', 'DESC']],
    });
    const sub = subRow && { ...snake(subRow), plan: undefined, plan_name: subRow.plan.name };
    const invoices = (
      await P.SubscriptionInvoice.findAll({
        where: { organizationId: req.params.id },
        order: [['issuedAt', 'DESC']],
        limit: 20,
      })
    ).map((i) => pick(i, ['invoice_number', 'kind', 'total', 'status', 'issued_at', 'paid_at']));
    const history = (
      await P.SubscriptionHistory.findAll({
        where: { organizationId: req.params.id },
        order: [['created_at', 'DESC']],
        limit: 30,
      })
    ).map((h) => pick(h, ['event', 'from_status', 'to_status', 'actor_type', 'created_at']));
    await audit(req, 'organization.billing.view', {
      targetType: 'organization',
      targetId: req.params.id,
      organizationId: req.params.id,
    });
    ok(res, {
      subscription: sub ? { ...sub, effectiveStatus: core.effectiveStatus(sub) } : null,
      invoices,
      history,
    });
  }),
);
// Goodwill / correction: push the paid period (or trial) out. Mandatory reason, fully audited.
router.post(
  '/organizations/:id/subscription/extend',
  validate(idp, 'params'),
  pa.requireSuperAdmin,
  validate(
    z
      .object({ days: z.number().int().min(1).max(365), reason: z.string().trim().min(5).max(300) })
      .strict(),
  ),
  asyncHandler(async (req, res) => {
    const out = await payments.inTx(async (ex) => {
      const sub = await core.latestSubscription(ex, req.params.id, true);
      if (!sub) throw notFound('Subscription not found');
      const eff = core.effectiveStatus(sub);
      const base = ['trialing'].includes(sub.status)
        ? new Date(Math.max(new Date(sub.trial_ends_at).getTime(), Date.now()))
        : new Date(Math.max(new Date(sub.current_period_end).getTime(), Date.now()));
      const end = addDays(base, req.body.days);
      if (sub.status === 'trialing' || eff === 'trialing')
        await ex.M.OrganizationSubscription.update(
          { trialEndsAt: end, currentPeriodEnd: end },
          { where: { id: sub.id }, ...ex.t },
        );
      else
        await ex.M.OrganizationSubscription.update(
          { status: 'active', currentPeriodEnd: end, graceEndsAt: null },
          { where: { id: sub.id }, ...ex.t },
        );
      await core.bumpAuthz(ex, req.params.id);
      await core.addHistory(ex, {
        orgId: req.params.id,
        subId: sub.id,
        event: 'extended',
        fromStatus: sub.status,
        toStatus: sub.status === 'trialing' ? 'trialing' : 'active',
        detail: { days: req.body.days, reason: req.body.reason },
        actorType: 'platform',
        actorId: req.platform.adminId,
      });
      return { newEnd: end };
    });
    await audit(req, 'subscription.extend', {
      targetType: 'organization',
      targetId: req.params.id,
      organizationId: req.params.id,
      detail: req.body,
    });
    ok(res, out);
  }),
);

router.get(
  '/invoices',
  asyncHandler(async (req, res) => {
    const rows = await P.SubscriptionInvoice.findAll({
      where: /^[0-9a-f-]{36}$/i.test(req.query.organizationId || '')
        ? { organizationId: req.query.organizationId }
        : {},
      include: orgName,
      order: [['issuedAt', 'DESC']],
      limit: 100,
    });
    ok(
      res,
      rows.map((i) => ({
        id: i.id,
        invoice_number: i.invoiceNumber,
        organization_id: i.organizationId,
        organization_name: i.organization.name,
        kind: i.kind,
        total: i.total,
        status: i.status,
        issued_at: i.issuedAt,
        paid_at: i.paidAt,
      })),
    );
  }),
);
router.get(
  '/payments',
  asyncHandler(async (_req, res) => {
    const rows = await P.SubscriptionPayment.findAll({
      include: [
        ...orgName,
        {
          model: P.SubscriptionInvoice,
          as: 'invoice',
          required: true,
          attributes: ['invoiceNumber'],
        },
      ],
      order: [['created_at', 'DESC']],
      limit: 100,
    });
    ok(
      res,
      rows.map((p) => ({
        id: p.id,
        organization_id: p.organizationId,
        organization_name: p.organization.name,
        invoice_number: p.invoice.invoiceNumber,
        method: p.method,
        amount: p.amount,
        status: p.status,
        failure_reason: p.failureReason,
        paid_at: p.paidAt,
        created_at: p.created_at,
      })),
    );
  }),
);
router.get(
  '/transactions',
  pa.requireSuperAdmin,
  asyncHandler(async (_req, res) =>
    ok(
      res,
      (await P.PaymentTransaction.findAll({ order: [['created_at', 'DESC']], limit: 100 })).map(
        (t) =>
          pick(t, [
            'id',
            'organization_id',
            'gateway',
            'type',
            'gateway_ref',
            'amount',
            'status',
            'created_at',
          ]),
      ),
    ),
  ),
);
router.get(
  '/webhook-events',
  pa.requireSuperAdmin,
  asyncHandler(async (_req, res) =>
    ok(
      res,
      (await P.WebhookEvent.findAll({ order: [['receivedAt', 'DESC']], limit: 100 })).map((w) =>
        pick(w, [
          'id',
          'provider',
          'event_id',
          'event_type',
          'status',
          'attempts',
          'error',
          'received_at',
          'processed_at',
        ]),
      ),
    ),
  ),
);

// ---------------- manual payment review ----------------
router.get(
  '/manual-payments',
  asyncHandler(async (req, res) =>
    ok(
      res,
      await payments.listManual({
        status: req.query.status ?? 'pending',
        page: req.query.page,
        limit: req.query.limit,
      }),
    ),
  ),
);
const review = (decision) =>
  asyncHandler(async (req, res) => {
    const r = await payments.reviewManual(
      req.platform.adminId,
      req.params.id,
      decision,
      req.body.note,
    );
    await audit(req, `manual_payment.${decision}`, {
      targetType: 'manual_payment_request',
      targetId: req.params.id,
      organizationId: r.organizationId,
      detail: { note: req.body.note },
    });
    ok(res, r);
  });
router.post(
  '/manual-payments/:id/approve',
  validate(idp, 'params'),
  pa.requireSuperAdmin,
  validate(z.object({ note: z.string().trim().max(300).optional() }).strict()),
  review('approve'),
);
router.post(
  '/manual-payments/:id/reject',
  validate(idp, 'params'),
  pa.requireSuperAdmin,
  validate(z.object({ note: z.string().trim().min(5).max(300) }).strict()),
  review('reject'),
);

// Proof file of a manual payment: a 5-minute signed link, and every view is audited.
router.get(
  '/manual-payments/:id/proof',
  validate(idp, 'params'),
  asyncHandler(async (req, res) => {
    const r = await P.ManualPaymentRequest.findByPk(req.params.id, {
      attributes: ['organizationId', 'proofFileId'],
    });
    const f = r?.proofFileId
      ? await P.FileAsset.findByPk(r.proofFileId, { paranoid: false })
      : null;
    if (!f) throw notFound('No proof attached');
    const link = require('../../helpers/cloudinary').signedDownloadUrl({
      publicId: f.publicId,
      resourceType: f.resourceType,
      format: f.format,
    });
    await audit(req, 'manual_payment.proof.view', {
      targetType: 'manual_payment_request',
      targetId: req.params.id,
      organizationId: r.organizationId,
    });
    ok(res, link);
  }),
);

// ---------------- operations ----------------
router.post(
  '/billing/run-lifecycle',
  pa.requireSuperAdmin,
  asyncHandler(async (req, res) => {
    const r = await payments.runLifecycle();
    await audit(req, 'billing.lifecycle', { detail: r });
    ok(res, r);
  }),
);
router.post(
  '/billing/reconcile',
  pa.requireSuperAdmin,
  asyncHandler(async (req, res) => {
    const r = await payments.reconcileRazorpay();
    await audit(req, 'billing.reconcile', { detail: r });
    ok(res, r);
  }),
);
module.exports = router;
