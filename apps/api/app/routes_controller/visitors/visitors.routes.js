// Visitor gate register: entry, approval, check-in / check-out.
const express = require('express');
const validate = require('../../middlewares/validate');
const authenticate = require('../../middlewares/authenticate');
const tenantContext = require('../../middlewares/tenantContext');
const requirePermission = require('../../middlewares/requirePermission');
const c = require('./visitors.controller');
const v = require('./visitors.validation');

const can = (key) => requirePermission(key, { anyScope: true }); // services narrow to the caller's hostels
const router = express.Router();
router.use('/visitors', authenticate, tenantContext);

router.get('/visitors', validate(v.list, 'query'), can('visitor.view'), c.list);
router.post('/visitors', validate(v.create), can('visitor.add'), c.create);
router.post(
  '/visitors/:id/approve',
  validate(v.id, 'params'),
  validate(v.decide),
  can('visitor.approve'),
  c.approve,
);
router.post(
  '/visitors/:id/reject',
  validate(v.id, 'params'),
  validate(v.reject),
  can('visitor.reject'),
  c.reject,
);
router.post('/visitors/:id/check-in', validate(v.id, 'params'), can('visitor.edit'), c.checkIn);
router.post('/visitors/:id/check-out', validate(v.id, 'params'), can('visitor.edit'), c.checkOut);
router.delete('/visitors/:id', validate(v.id, 'params'), can('visitor.delete'), c.remove);
module.exports = router;
