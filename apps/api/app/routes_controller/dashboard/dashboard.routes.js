const express = require('express');
const asyncHandler = require('../../../utils/lib/asyncHandler');
const authenticate = require('../../middlewares/authenticate');
const tenantContext = require('../../middlewares/tenantContext');
const { withTenant } = require('../../db/tenant');
const { getPermissions } = require('../../helpers/permissionService');
const svc = require('./dashboard.service');
const { buildHostel } = require('./hostel.dashboard');
const requirePermission = require('../../middlewares/requirePermission');
const validate = require('../../middlewares/validate');
const { z } = require('zod');
const { RANGES } = require('../../helpers/months');

const rangeQuery = z.object({ range: z.enum(RANGES).default('month') });

// Needs dashboard.view; each widget is then filtered by the rights (and hostels) the member holds.
const router = express.Router();
router.get(
  '/dashboard',
  authenticate,
  tenantContext,
  requirePermission('dashboard.view', { anyScope: true }),
  validate(rangeQuery, 'query'),
  asyncHandler(async (req, res) =>
    res.json({
      success: true,
      data: await withTenant(req.tenant, async (ctx) =>
        svc.build(ctx, await getPermissions(req.tenant, ctx), req.query.range),
      ),
    }),
  ),
);
// One hostel's dashboard: needs hostel.view for that hostel; each section needs its own right there.
router.get(
  '/dashboard/hostels/:id',
  authenticate,
  tenantContext,
  requirePermission('dashboard.view', { anyScope: true }),
  validate(z.object({ id: z.string().uuid() }), 'params'),
  validate(rangeQuery, 'query'),
  asyncHandler(async (req, res) =>
    res.json({
      success: true,
      data: await withTenant(req.tenant, async (ctx) =>
        buildHostel(ctx, await getPermissions(req.tenant, ctx), req.params.id, req.query.range),
      ),
    }),
  ),
);
module.exports = router;
