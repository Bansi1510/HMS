// Mess: plans, weekly menu, student subscriptions and per-meal attendance.
const express = require('express');
const validate = require('../../middlewares/validate');
const authenticate = require('../../middlewares/authenticate');
const tenantContext = require('../../middlewares/tenantContext');
const requirePermission = require('../../middlewares/requirePermission');
const c = require('./mess.controller');
const v = require('./mess.validation');

const can = (key) => requirePermission(key, { anyScope: true }); // services narrow to the caller's hostels
const router = express.Router();
router.use('/mess', authenticate, tenantContext);

router.get('/mess/plans', can('mess_plan.view'), c.listPlans);
router.post('/mess/plans', validate(v.createPlan), can('mess_plan.add'), c.createPlan);
router.patch(
  '/mess/plans/:id',
  validate(v.id, 'params'),
  validate(v.updatePlan),
  can('mess_plan.edit'),
  c.updatePlan,
);
router.delete('/mess/plans/:id', validate(v.id, 'params'), can('mess_plan.delete'), c.deletePlan);

router.get('/mess/menu', validate(v.hostelQ, 'query'), can('mess_menu.view'), c.getMenu);
router.put('/mess/menu', validate(v.saveMenu), can('mess_menu.edit'), c.saveMenu);

router.get('/mess/subscriptions', can('mess_subscription.view'), c.listSubs);
router.post(
  '/mess/subscriptions',
  validate(v.createSub),
  can('mess_subscription.add'),
  c.createSub,
);
router.patch(
  '/mess/subscriptions/:id',
  validate(v.id, 'params'),
  validate(v.updateSub),
  can('mess_subscription.edit'),
  c.updateSub,
);

router.get(
  '/mess/attendance/roster',
  validate(v.roster, 'query'),
  can('mess_attendance.view'),
  c.roster,
);
router.post('/mess/attendance/mark', validate(v.mark), can('mess_attendance.add'), c.mark);
router.get(
  '/mess/attendance/summary',
  validate(v.summary, 'query'),
  can('mess_attendance.view'),
  c.summary,
);
module.exports = router;
