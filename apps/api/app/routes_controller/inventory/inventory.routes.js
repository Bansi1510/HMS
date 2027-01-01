// Consumable stock: items and the append-only stock ledger. Specific paths before /inventory/items/:id.
const express = require('express');
const validate = require('../../middlewares/validate');
const authenticate = require('../../middlewares/authenticate');
const tenantContext = require('../../middlewares/tenantContext');
const requirePermission = require('../../middlewares/requirePermission');
const c = require('./inventory.controller');
const v = require('./inventory.validation');

const can = (key) => requirePermission(key, { anyScope: true }); // services narrow to the caller's hostels
const router = express.Router();
router.use('/inventory', authenticate, tenantContext);

router.get('/inventory/items', validate(v.list, 'query'), can('inventory_item.view'), c.list);
router.get(
  '/inventory/items/summary',
  validate(v.summary, 'query'),
  can('inventory_item.view'),
  c.summary,
);
router.post('/inventory/items', validate(v.create), can('inventory_item.add'), c.create);
router.get('/inventory/items/:id', validate(v.id, 'params'), can('inventory_item.view'), c.get);
router.patch(
  '/inventory/items/:id',
  validate(v.id, 'params'),
  validate(v.update),
  can('inventory_item.edit'),
  c.update,
);
router.delete(
  '/inventory/items/:id',
  validate(v.id, 'params'),
  can('inventory_item.delete'),
  c.remove,
);
// stock in needs .add, out / adjust needs .edit: the service checks the right for the movement type
router.post(
  '/inventory/items/:id/stock',
  validate(v.id, 'params'),
  validate(v.stock),
  can('inventory_item.view'),
  c.stock,
);
router.get(
  '/inventory/movements',
  validate(v.movements, 'query'),
  can('inventory_item.view'),
  c.movements,
);
router.post(
  '/inventory/movements/:id/reverse',
  validate(v.id, 'params'),
  validate(v.reverse),
  can('inventory_item.delete'),
  c.reverse,
);
module.exports = router;
