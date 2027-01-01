// Vendors / suppliers (organization-wide records, so the rights are organization-wide too).
const express = require('express');
const validate = require('../../middlewares/validate');
const authenticate = require('../../middlewares/authenticate');
const tenantContext = require('../../middlewares/tenantContext');
const requirePermission = require('../../middlewares/requirePermission');
const c = require('./vendors.controller');
const v = require('./vendors.validation');

const router = express.Router();
router.use('/vendors', authenticate, tenantContext);

router.get('/vendors', validate(v.list, 'query'), requirePermission('vendor.view'), c.list);
router.post('/vendors', validate(v.create), requirePermission('vendor.add'), c.create);
router.get('/vendors/:id', validate(v.id, 'params'), requirePermission('vendor.view'), c.get);
router.patch(
  '/vendors/:id',
  validate(v.id, 'params'),
  validate(v.update),
  requirePermission('vendor.edit'),
  c.update,
);
router.delete(
  '/vendors/:id',
  validate(v.id, 'params'),
  requirePermission('vendor.delete'),
  c.remove,
);
module.exports = router;
