const router = require('express').Router();
const { z } = require('zod');
const asyncHandler = require('../../../utils/lib/asyncHandler');
const validate = require('../../middlewares/validate');
const authenticate = require('../../middlewares/authenticate');
const tenantContext = require('../../middlewares/tenantContext');
const requirePermission = require('../../middlewares/requirePermission');
const { withTenant } = require('../../db/tenant');
const svc = require('./org.service');
const authSvc = require('../auth/auth.service');
const { mobile } = require('../auth/auth.schemas');

const uuid = z.string().uuid();
const txt = (n) => z.string().trim().min(1).max(n);
const opt = (n) => z.string().trim().max(n).optional().nullable();
const ok = (res, data, status = 200) => res.status(status).json({ success: true, data });
const tx = (req, fn) => withTenant(req.tenant, fn);
const h = (fn, status = 200) =>
  asyncHandler(async (req, res) => ok(res, await tx(req, (ctx) => fn(req, ctx)), status));
const idp = z.object({ id: uuid });

const S = {
  register: z
    .object({
      name: txt(200),
      email: z.string().email().max(255).optional(),
      phone: opt(20),
      city: opt(100),
      state: opt(100),
    })
    .strict(),
  profile: z
    .object({
      name: txt(200),
      email: z.string().email().max(255).nullable(),
      phone: opt(20),
      address: opt(500),
      city: opt(100),
      state: opt(100),
      pincode: opt(10),
      timezone: txt(60),
    })
    .partial()
    .strict(),
  branch: z
    .object({
      code: z
        .string()
        .trim()
        .regex(/^[A-Za-z0-9_-]{1,30}$/),
      name: txt(150),
      address: opt(500),
      city: opt(100),
      state: opt(100),
      pincode: opt(10),
      phone: opt(20),
      email: z.string().email().nullable().optional(),
    })
    .strict(),
  branchPatch: z
    .object({
      code: z
        .string()
        .trim()
        .regex(/^[A-Za-z0-9_-]{1,30}$/),
      name: txt(150),
      address: opt(500),
      city: opt(100),
      state: opt(100),
      pincode: opt(10),
      phone: opt(20),
      email: z.string().email().nullable(),
      status: z.enum(['active', 'inactive']),
    })
    .partial()
    .strict(),
  member: z
    .object({
      mobile,
      name: txt(150).optional(),
      email: z.string().email().optional(),
      memberType: z.enum(['staff', 'student', 'guardian']).default('staff'),
      roleIds: z.array(uuid).max(10).optional(),
    })
    .strict(),
  status: z.object({ status: z.enum(['active', 'suspended', 'removed']) }).strict(),
};

// Registration needs only authentication (user has no organization yet). Returns tokens scoped to the new org.
router.post(
  '/',
  authenticate,
  validate(S.register),
  asyncHandler(async (req, res) => {
    const { organization } = await svc.registerOrganization(req.auth.userId, req.body);
    const tokens = await authSvc.switchOrganization({
      auth: req.auth,
      organizationId: organization.id,
    });
    ok(
      res,
      {
        organization: { id: organization.id, name: organization.name, slug: organization.slug },
        ...tokens,
      },
      201,
    );
  }),
);

router.use(authenticate, tenantContext);
router.get(
  '/current',
  requirePermission('organization.view'),
  h((req, ctx) => svc.getProfile(ctx)),
);
router.patch(
  '/current',
  validate(S.profile),
  requirePermission('organization.edit'),
  h((req, ctx) => svc.updateProfile(ctx, req.body)),
);

router.get(
  '/branches',
  requirePermission('branch.view'),
  h((req, ctx) => svc.listBranches(ctx, req.query)),
);
router.post(
  '/branches',
  validate(S.branch),
  requirePermission('branch.add'),
  h((req, ctx) => svc.createBranch(ctx, req.body), 201),
);
router.patch(
  '/branches/:id',
  validate(idp, 'params'),
  validate(S.branchPatch),
  requirePermission('branch.edit'),
  h((req, ctx) => svc.updateBranch(ctx, req.params.id, req.body)),
);
router.delete(
  '/branches/:id',
  validate(idp, 'params'),
  requirePermission('branch.delete'),
  h((req, ctx) => svc.deleteBranch(ctx, req.params.id)),
);

router.get(
  '/members',
  requirePermission('org_user.view'),
  h((req, ctx) => svc.listMembers(ctx, req.query)),
);
router.post(
  '/members',
  validate(S.member),
  requirePermission('org_user.add'),
  h((req, ctx) => svc.addMember(ctx, req.permissions, req.body), 201),
);
router.patch(
  '/members/:id/status',
  validate(idp, 'params'),
  validate(S.status),
  requirePermission('org_user.edit'),
  h((req, ctx) => svc.setMemberStatus(ctx, req.permissions, req.params.id, req.body.status)),
);
module.exports = router;
