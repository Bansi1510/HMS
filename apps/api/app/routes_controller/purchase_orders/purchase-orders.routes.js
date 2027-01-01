// Purchase orders: draft -> approved -> received (stock-in) | cancelled. Specific paths before /purchase-orders/:id.
const express = require('express');
const validate = require('../../middlewares/validate');
const authenticate = require('../../middlewares/authenticate');
const tenantContext = require('../../middlewares/tenantContext');
const requirePermission = require('../../middlewares/requirePermission');
const c = require('./purchase-orders.controller');
const v = require('./purchase-orders.validation');

const can = (key) => requirePermission(key, { anyScope: true }); // services narrow to the caller's hostels
const router = express.Router();
router.use('/purchase-orders', authenticate, tenantContext);

router.get('/purchase-orders', validate(v.list, 'query'), can('purchase_order.view'), c.list);
router.get(
  '/purchase-orders/summary',
  validate(v.summary, 'query'),
  can('purchase_order.view'),
  c.summary,
);
router.post('/purchase-orders', validate(v.create), can('purchase_order.add'), c.create);
router.get('/purchase-orders/:id', validate(v.id, 'params'), can('purchase_order.view'), c.get);
router.patch(
  '/purchase-orders/:id',
  validate(v.id, 'params'),
  validate(v.update),
  can('purchase_order.edit'),
  c.update,
);
router.post(
  '/purchase-orders/:id/approve',
  validate(v.id, 'params'),
  can('purchase_order.approve'),
  c.approve,
);
router.post(
  '/purchase-orders/:id/receive',
  validate(v.id, 'params'),
  validate(v.receive),
  can('purchase_order.edit'),
  c.receive,
);
router.post(
  '/purchase-orders/:id/cancel',
  validate(v.id, 'params'),
  validate(v.cancel),
  can('purchase_order.cancel'),
  c.cancel,
);
router.delete(
  '/purchase-orders/:id',
  validate(v.id, 'params'),
  can('purchase_order.delete'),
  c.remove,
);
module.exports = router;
