const router = require('express').Router();
const rateLimit = require('express-rate-limit');
const asyncHandler = require('../../../utils/lib/asyncHandler');
const validate = require('../../middlewares/validate');
const authenticate = require('../../middlewares/authenticate');
const s = require('./auth.schemas');
const svc = require('./auth.service');
const config = require('../../../config');
const { forbidden } = require('../../../utils/lib/errors');

const meta = (req) => ({ ip: req.ip, ua: req.headers['user-agent'] });
const ok = (res, data, status = 200) => res.status(status).json({ success: true, data });
// Coarse per-IP limiter on top of the DB-backed per-mobile limits.
const authLimiter = rateLimit({
  windowMs: 15 * 60_000,
  limit: config.env === 'test' ? 1000 : 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, error: { code: 'RATE_LIMITED', message: 'Too many requests' } },
});

router.use(authLimiter);
router.post(
  '/otp/request',
  validate(s.requestOtp),
  asyncHandler(async (req, res) => ok(res, await svc.requestOtp({ ...req.body, ...meta(req) }))),
);
router.post(
  '/otp/verify',
  validate(s.verifyOtp),
  asyncHandler(async (req, res) => ok(res, await svc.verifyOtp({ ...req.body, ...meta(req) }))),
);
router.post(
  '/password/login',
  validate(s.passwordLogin),
  asyncHandler(async (req, res) => ok(res, await svc.passwordLogin({ ...req.body, ...meta(req) }))),
);
router.post(
  '/refresh',
  validate(s.refresh),
  asyncHandler(async (req, res) => ok(res, await svc.refresh({ ...req.body, ...meta(req) }))),
);

router.use(authenticate);
router.post(
  '/password/change',
  validate(s.changePassword),
  asyncHandler(async (req, res) => {
    if (req.auth.impersonatedBy)
      throw forbidden('A support session cannot change the user’s password');
    ok(
      res,
      await svc.changePassword({
        userId: req.auth.userId,
        sessionId: req.auth.sessionId,
        ...req.body,
        ...meta(req),
      }),
    );
  }),
);
router.post(
  '/switch-organization',
  validate(s.switchOrg),
  asyncHandler(async (req, res) =>
    ok(res, await svc.switchOrganization({ auth: req.auth, ...req.body })),
  ),
);
router.post(
  '/logout',
  asyncHandler(async (req, res) => {
    await svc.revokeSession(req.auth.userId, req.auth.sessionId);
    ok(res, { loggedOut: true });
  }),
);
router.post(
  '/logout-all',
  asyncHandler(async (req, res) => {
    await svc.revokeAll(req.auth.userId);
    ok(res, { loggedOut: true });
  }),
);
router.get(
  '/me',
  asyncHandler(async (req, res) =>
    ok(res, {
      userId: req.auth.userId,
      activeOrganizationId: req.auth.organizationId,
      organizations: await svc.listMemberships(req.auth.userId),
    }),
  ),
);
router.get(
  '/sessions',
  asyncHandler(async (req, res) =>
    ok(res, await svc.listSessions(req.auth.userId, req.auth.sessionId)),
  ),
);
router.delete(
  '/sessions/:id',
  asyncHandler(async (req, res) => {
    const n = await svc.revokeSession(req.auth.userId, req.params.id, 'device_removed');
    if (!n) throw svc.notFound('Session not found');
    ok(res, { revoked: true });
  }),
);
router.get(
  '/login-history',
  asyncHandler(async (req, res) => ok(res, await svc.loginHistory(req.auth.userId))),
);
module.exports = router;
