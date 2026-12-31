// Attendance (daily roll call per hostel) and leave requests (with approval).
const express = require('express');
const validate = require('../../middlewares/validate');
const authenticate = require('../../middlewares/authenticate');
const tenantContext = require('../../middlewares/tenantContext');
const requirePermission = require('../../middlewares/requirePermission');
const att = require('./attendance.controller');
const lv = require('./leave.controller');
const vAtt = require('./attendance.validation');
const vLv = require('./leave.validation');

const can = (key) => requirePermission(key, { anyScope: true }); // services narrow to the caller's hostels
const router = express.Router();
router.use(['/attendance', '/leaves'], authenticate, tenantContext);

router.get(
  '/attendance/roster',
  validate(vAtt.roster, 'query'),
  can('attendance.view'),
  att.roster,
);
router.post('/attendance/mark', validate(vAtt.mark), can('attendance.add'), att.mark);
router.get(
  '/attendance/summary',
  validate(vAtt.summary, 'query'),
  can('attendance.view'),
  att.summary,
);
router.get(
  '/attendance/records',
  validate(vAtt.records, 'query'),
  can('attendance.view'),
  att.records,
);

router.get('/leaves', can('leave.view'), lv.list);
router.post('/leaves', validate(vLv.create), can('leave.add'), lv.create);
router.patch(
  '/leaves/:id',
  validate(vLv.id, 'params'),
  validate(vLv.update),
  can('leave.edit'),
  lv.update,
);
router.post(
  '/leaves/:id/cancel',
  validate(vLv.id, 'params'),
  validate(vLv.cancel),
  can('leave.cancel'),
  lv.cancel,
);
router.post(
  '/leaves/:id/approve',
  validate(vLv.id, 'params'),
  validate(vLv.decide),
  can('leave.approve'),
  lv.approve,
);
router.post(
  '/leaves/:id/reject',
  validate(vLv.id, 'params'),
  validate(vLv.reject),
  can('leave.reject'),
  lv.reject,
);
module.exports = router;
