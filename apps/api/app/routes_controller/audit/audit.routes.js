// Activity audit log of the signed-in hostel account (its own data only).
const express = require('express');
const validate = require('../../middlewares/validate');
const authenticate = require('../../middlewares/authenticate');
const tenantContext = require('../../middlewares/tenantContext');
const requirePermission = require('../../middlewares/requirePermission');
const c = require('./audit.controller');
const v = require('./audit.validation');

const router = express.Router();
router.use('/audit-logs', authenticate, tenantContext);
router.get('/audit-logs', validate(v.list, 'query'), requirePermission('audit_log.view'), c.list);
router.get('/audit-logs/facets', requirePermission('audit_log.view'), c.facets);
module.exports = router;
