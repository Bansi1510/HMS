const express = require('express');
const asyncHandler = require('../../../utils/lib/asyncHandler');
const authenticate = require('../../middlewares/authenticate');
const tenantContext = require('../../middlewares/tenantContext');
const { withTenant } = require('../../db/tenant');
const { getPermissions } = require('../../helpers/permissionService');
const svc = require('./dashboard.service');

// No single right: every signed-in member may open the dashboard; each widget is filtered by the rights (and hostels) they hold.
const router = express.Router();
router.get(
  '/dashboard',
  authenticate,
  tenantContext,
  asyncHandler(async (req, res) =>
    res.json({
      success: true,
      data: await withTenant(req.tenant, async (ctx) =>
        svc.build(ctx, await getPermissions(req.tenant, ctx)),
      ),
    }),
  ),
);
module.exports = router;
