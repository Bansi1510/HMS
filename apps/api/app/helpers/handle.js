// Wraps a controller action: runs it inside a tenant transaction (RLS context from the authenticated token) and sends { success, data }.
const asyncHandler = require('../../utils/lib/asyncHandler');
const { withTenant } = require('../db/tenant');

const handle = (action, status = 200) =>
  asyncHandler(async (req, res) => {
    const data = await withTenant(req.tenant, (ctx) => action(req, ctx));
    res.status(status).json({ success: true, data });
  });
module.exports = { handle };
