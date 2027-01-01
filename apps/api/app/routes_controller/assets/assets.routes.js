// Fixed assets with a status and an append-only history. Specific paths before /assets/:id.
const express = require('express');
const validate = require('../../middlewares/validate');
const authenticate = require('../../middlewares/authenticate');
const tenantContext = require('../../middlewares/tenantContext');
const requirePermission = require('../../middlewares/requirePermission');
const c = require('./assets.controller');
const v = require('./assets.validation');

const can = (key) => requirePermission(key, { anyScope: true }); // services narrow to the caller's hostels
const router = express.Router();
router.use('/assets', authenticate, tenantContext);

router.get('/assets', validate(v.list, 'query'), can('asset.view'), c.list);
router.get('/assets/summary', validate(v.summary, 'query'), can('asset.view'), c.summary);
router.post('/assets', validate(v.create), can('asset.add'), c.create);
router.get('/assets/:id', validate(v.id, 'params'), can('asset.view'), c.get);
router.get('/assets/:id/history', validate(v.id, 'params'), can('asset.view'), c.history);
router.patch(
  '/assets/:id',
  validate(v.id, 'params'),
  validate(v.update),
  can('asset.edit'),
  c.update,
);
router.post(
  '/assets/:id/status',
  validate(v.id, 'params'),
  validate(v.status),
  can('asset.edit'),
  c.setStatus,
);
router.delete('/assets/:id', validate(v.id, 'params'), can('asset.delete'), c.remove);
module.exports = router;
