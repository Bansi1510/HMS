// Maintenance work orders: requested -> approved -> in_progress -> completed. Specific paths before /maintenance/:id.
const express = require('express');
const validate = require('../../middlewares/validate');
const authenticate = require('../../middlewares/authenticate');
const tenantContext = require('../../middlewares/tenantContext');
const requirePermission = require('../../middlewares/requirePermission');
const c = require('./maintenance.controller');
const v = require('./maintenance.validation');

const can = (key) => requirePermission(key, { anyScope: true }); // services narrow to the caller's hostels
const router = express.Router();
router.use('/maintenance', authenticate, tenantContext);

router.get('/maintenance', validate(v.list, 'query'), can('maintenance_request.view'), c.list);
router.get(
  '/maintenance/summary',
  validate(v.summary, 'query'),
  can('maintenance_request.view'),
  c.summary,
);
router.post('/maintenance', validate(v.create), can('maintenance_request.add'), c.create);
router.get('/maintenance/:id', validate(v.id, 'params'), can('maintenance_request.view'), c.get);
router.patch(
  '/maintenance/:id',
  validate(v.id, 'params'),
  validate(v.update),
  can('maintenance_request.edit'),
  c.update,
);
router.post(
  '/maintenance/:id/approve',
  validate(v.id, 'params'),
  validate(v.approve),
  can('maintenance_request.approve'),
  c.approve,
);
router.post(
  '/maintenance/:id/reject',
  validate(v.id, 'params'),
  validate(v.reject),
  can('maintenance_request.approve'),
  c.reject,
);
router.post(
  '/maintenance/:id/start',
  validate(v.id, 'params'),
  can('maintenance_request.edit'),
  c.start,
);
router.post(
  '/maintenance/:id/complete',
  validate(v.id, 'params'),
  validate(v.complete),
  can('maintenance_request.edit'),
  c.complete,
);
router.post(
  '/maintenance/:id/cancel',
  validate(v.id, 'params'),
  validate(v.cancel),
  can('maintenance_request.cancel'),
  c.cancel,
);
router.delete(
  '/maintenance/:id',
  validate(v.id, 'params'),
  can('maintenance_request.delete'),
  c.remove,
);
module.exports = router;
