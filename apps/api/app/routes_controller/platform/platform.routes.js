const router = require('express').Router();
const { z } = require('zod');
const rateLimit = require('express-rate-limit');
const asyncHandler = require('../../../utils/lib/asyncHandler');
const validate = require('../../middlewares/validate');
const config = require('../../../config');
const { mobile } = require('../auth/auth.schemas');
const pa = require('./platform.auth');
const svc = require('./platform.service');
const hostels = require('./platform.hostels');
const orgs = require('./platform.organizations');

const ok = (res, data) => res.json({ success: true, data });
const meta = (req) => ({ ip: req.ip, ua: req.headers['user-agent'] });
const limiter = rateLimit({
  windowMs: 15 * 60_000,
  limit: config.env === 'test' ? 1000 : 30,
  standardHeaders: true,
  legacyHeaders: false,
});
const uuid = z.string().uuid();
const { platformDb } = require('../../db/platform');
const { AppError } = require('../../../utils/lib/errors');
router.use((_req, _res, next) =>
  platformDb
    ? next()
    : next(new AppError(503, 'PLATFORM_DISABLED', 'Platform access is not configured')),
);

router.post(
  '/auth/otp/request',
  limiter,
  validate(z.object({ mobile }).strict()),
  asyncHandler(async (req, res) => ok(res, await pa.requestOtp({ ...req.body, ...meta(req) }))),
);
router.post(
  '/auth/otp/verify',
  limiter,
  validate(z.object({ mobile, otp: z.string().regex(/^\d{6}$/) }).strict()),
  asyncHandler(async (req, res) => ok(res, await pa.verifyOtp({ ...req.body, ...meta(req) }))),
);
router.post(
  '/auth/password',
  limiter,
  validate(
    z
      .object({
        username: z.string().trim().min(3).max(40).optional(),
        mobile: mobile.optional(),
        password: z.string().min(1).max(128),
      })
      .strict()
      .refine((b) => b.username || b.mobile, 'Enter your username'),
  ),
  asyncHandler(async (req, res) => ok(res, await pa.passwordLogin({ ...req.body, ...meta(req) }))),
);
router.post(
  '/auth/refresh',
  limiter,
  validate(z.object({ refreshToken: z.string().min(20).max(300) }).strict()),
  asyncHandler(async (req, res) => ok(res, await pa.refresh({ ...req.body, ip: req.ip }))),
);

router.use(pa.authenticatePlatform);
router.get('/me', (req, res) => ok(res, req.platform));
router.post(
  '/auth/logout',
  asyncHandler(async (req, res) => {
    await pa.logout(req.platform.adminId, req.platform.sessionId);
    ok(res, { loggedOut: true });
  }),
);
router.get(
  '/dashboard',
  asyncHandler(async (_req, res) => ok(res, await svc.dashboard())),
);
router.get(
  '/organizations',
  asyncHandler(async (req, res) => ok(res, await svc.listOrganizations(req.query))),
);
router.get(
  '/hostels',
  asyncHandler(async (req, res) => ok(res, await svc.listHostels(req.query))),
);

const txt = (n) => z.string().trim().min(1).max(n);
const optTxt = (n) => z.string().trim().max(n).optional().nullable();
const hostelBody = {
  code: z.string().trim().min(1).max(30),
  name: txt(150),
  type: z.enum(['boys', 'girls', 'coed']),
  address: optTxt(500),
  phone: optTxt(20),
  email: z.string().trim().email().max(255).optional().nullable().or(z.literal('')),
};
const clean = (o) =>
  Object.fromEntries(Object.entries(o).map(([k, v]) => [k, v === '' ? null : v]));
const adminCtx = (req) => ({ adminId: req.platform.adminId, ip: req.ip, requestId: req.id });
router.post(
  '/hostels',
  pa.requireSuperAdmin,
  validate(z.object({ organizationId: uuid, branchId: uuid.optional(), ...hostelBody }).strict()),
  asyncHandler(async (req, res) => {
    const out = await hostels.createHostel(adminCtx(req), clean(req.body));
    res.status(201);
    ok(res, out);
  }),
);
router.patch(
  '/hostels/:id',
  validate(z.object({ id: uuid }), 'params'),
  pa.requireSuperAdmin,
  validate(
    z
      .object({ ...hostelBody, status: z.enum(['active', 'inactive']) })
      .partial()
      .strict()
      .refine((o) => Object.keys(o).length > 0, 'Nothing to update'),
  ),
  asyncHandler(async (req, res) =>
    ok(res, await hostels.updateHostel(adminCtx(req), req.params.id, clean(req.body))),
  ),
);
router.get(
  '/hostels/:id/dependents',
  validate(z.object({ id: uuid }), 'params'),
  pa.requireSuperAdmin,
  asyncHandler(async (req, res) =>
    ok(res, await hostels.hostelDependents(adminCtx(req), req.params.id)),
  ),
);
router.delete(
  '/hostels/:id',
  validate(z.object({ id: uuid }), 'params'),
  pa.requireSuperAdmin,
  asyncHandler(async (req, res) =>
    ok(res, await hostels.deleteHostel(adminCtx(req), req.params.id)),
  ),
);
const orgBody = {
  name: txt(200),
  email: z.string().trim().email().max(255).optional().nullable().or(z.literal('')),
  phone: optTxt(20),
  address: optTxt(500),
  city: optTxt(100),
  state: optTxt(100),
  pincode: optTxt(10),
};
router.post(
  '/organizations',
  pa.requireSuperAdmin,
  validate(
    z
      .object({
        ...orgBody,
        owner: z
          .object({
            name: txt(120),
            mobile,
            email: z.string().trim().email().max(255).optional().nullable().or(z.literal('')),
          })
          .strict(),
      })
      .strict(),
  ),
  asyncHandler(async (req, res) => {
    const { owner, ...o } = req.body;
    const out = await orgs.createOrganization(adminCtx(req), {
      ...clean(o),
      owner: clean(owner),
    });
    res.status(201);
    ok(res, out);
  }),
);
router.patch(
  '/organizations/:id',
  validate(z.object({ id: uuid }), 'params'),
  pa.requireSuperAdmin,
  validate(z.object(orgBody).partial().strict()),
  asyncHandler(async (req, res) =>
    ok(res, await orgs.updateOrganization(adminCtx(req), req.params.id, clean(req.body))),
  ),
);
router.get(
  '/organizations/:id',
  validate(z.object({ id: uuid }), 'params'),
  asyncHandler(async (req, res) => {
    const d = await svc.organizationDetail(req.params.id);
    await pa.audit({
      adminId: req.platform.adminId,
      action: 'organization.view',
      targetType: 'organization',
      targetId: d.id,
      organizationId: d.id,
      ip: req.ip,
      requestId: req.id,
    });
    ok(res, d);
  }),
);
const reason = z.object({ reason: z.string().trim().min(5).max(300) }).strict();
const setStatus = (status) =>
  asyncHandler(async (req, res) =>
    ok(
      res,
      await svc.setOrganizationStatus(
        { adminId: req.platform.adminId, ip: req.ip, requestId: req.id },
        req.params.id,
        status,
        req.body.reason,
      ),
    ),
  );
router.post(
  '/organizations/:id/enter',
  validate(z.object({ id: uuid }), 'params'),
  pa.requireSuperAdmin,
  validate(
    z.object({ reason: z.string().trim().max(300).optional(), userId: uuid.optional() }).strict(),
  ),
  asyncHandler(async (req, res) =>
    ok(
      res,
      await svc.enterOrganization(
        { adminId: req.platform.adminId, ip: req.ip, requestId: req.id },
        req.params.id,
        req.body.reason,
        req.body.userId,
      ),
    ),
  ),
);
router.get(
  '/organizations/:id/members',
  validate(z.object({ id: uuid }), 'params'),
  pa.requireSuperAdmin,
  asyncHandler(async (req, res) => ok(res, await svc.listMembers(req.params.id))),
);
router.post(
  '/organizations/:id/suspend',
  validate(z.object({ id: uuid }), 'params'),
  pa.requireSuperAdmin,
  validate(reason),
  setStatus('suspended'),
);
router.post(
  '/organizations/:id/activate',
  validate(z.object({ id: uuid }), 'params'),
  pa.requireSuperAdmin,
  validate(reason),
  setStatus('active'),
);
router.use(require('./platform.billing'));
router.get(
  '/audit-logs',
  pa.requireSuperAdmin,
  asyncHandler(async (req, res) =>
    ok(
      res,
      await svc.listAudit({
        organizationId: req.query.organizationId,
        page: req.query.page,
        limit: req.query.limit,
      }),
    ),
  ),
);
module.exports = router;
