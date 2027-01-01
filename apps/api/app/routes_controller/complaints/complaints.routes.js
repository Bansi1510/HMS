// Complaints (tickets) with a comment timeline. Specific paths before /complaints/:id.
const express = require('express');
const validate = require('../../middlewares/validate');
const authenticate = require('../../middlewares/authenticate');
const tenantContext = require('../../middlewares/tenantContext');
const requirePermission = require('../../middlewares/requirePermission');
const c = require('./complaints.controller');
const v = require('./complaints.validation');

const can = (key) => requirePermission(key, { anyScope: true }); // services narrow to the caller's hostels
const router = express.Router();
router.use('/complaints', authenticate, tenantContext);

router.get('/complaints', validate(v.list, 'query'), can('complaint.view'), c.list);
router.get('/complaints/summary', validate(v.summary, 'query'), can('complaint.view'), c.summary);
router.post('/complaints', validate(v.create), can('complaint.add'), c.create);
router.get('/complaints/:id', validate(v.id, 'params'), can('complaint.view'), c.get);
router.patch(
  '/complaints/:id',
  validate(v.id, 'params'),
  validate(v.update),
  can('complaint.edit'),
  c.update,
);
router.post(
  '/complaints/:id/assign',
  validate(v.id, 'params'),
  validate(v.assign),
  can('complaint.edit'),
  c.assign,
);
router.post(
  '/complaints/:id/status',
  validate(v.id, 'params'),
  validate(v.status),
  can('complaint.edit'),
  c.setStatus,
);
router.post(
  '/complaints/:id/comments',
  validate(v.id, 'params'),
  validate(v.comment),
  can('complaint.edit'),
  c.comment,
);
router.post(
  '/complaints/:id/cancel',
  validate(v.id, 'params'),
  validate(v.cancel),
  can('complaint.cancel'),
  c.cancel,
);
router.delete('/complaints/:id', validate(v.id, 'params'), can('complaint.delete'), c.remove);
module.exports = router;
