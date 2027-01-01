// Staff & payroll: staff members, shifts, daily staff attendance and monthly salary slips.
// Specific paths are declared before /staff/:id.
const express = require('express');
const validate = require('../../middlewares/validate');
const authenticate = require('../../middlewares/authenticate');
const tenantContext = require('../../middlewares/tenantContext');
const requirePermission = require('../../middlewares/requirePermission');
const c = require('./staff.controller');
const v = require('./staff.validation');

const can = (key) => requirePermission(key, { anyScope: true }); // services narrow to the caller's hostels
const router = express.Router();
router.use('/staff', authenticate, tenantContext);

router.get('/staff/shifts', can('shift.view'), c.listShifts);
router.post('/staff/shifts', validate(v.createShift), can('shift.add'), c.createShift);
router.patch(
  '/staff/shifts/:id',
  validate(v.id, 'params'),
  validate(v.updateShift),
  can('shift.edit'),
  c.updateShift,
);
router.delete('/staff/shifts/:id', validate(v.id, 'params'), can('shift.delete'), c.removeShift);

router.get(
  '/staff/attendance/roster',
  validate(v.roster, 'query'),
  can('staff_attendance.view'),
  c.roster,
);
router.post('/staff/attendance/mark', validate(v.mark), can('staff_attendance.add'), c.mark);
router.get(
  '/staff/attendance/summary',
  validate(v.summary, 'query'),
  can('staff_attendance.view'),
  c.summary,
);

router.get('/staff/salary', can('salary.view'), c.listSalary);
router.post('/staff/salary/generate', validate(v.generate), can('salary.add'), c.generate);
router.patch(
  '/staff/salary/:id',
  validate(v.id, 'params'),
  validate(v.updateSlip),
  can('salary.edit'),
  c.updateSlip,
);
router.post(
  '/staff/salary/:id/approve',
  validate(v.id, 'params'),
  can('salary.approve'),
  c.approve,
);
router.post(
  '/staff/salary/:id/pay',
  validate(v.id, 'params'),
  validate(v.pay),
  can('salary.approve'),
  c.pay,
);
router.post(
  '/staff/salary/:id/cancel',
  validate(v.id, 'params'),
  validate(v.reasonBody),
  can('salary.edit'),
  c.cancel,
);
router.post(
  '/staff/salary/:id/reverse',
  validate(v.id, 'params'),
  validate(v.reasonBody),
  can('salary.view'), // the service requires salary.delete or salary.approve for the slip's hostel
  c.reverse,
);

router.get('/staff', can('staff.view'), c.list);
router.post('/staff', validate(v.createStaff), can('staff.add'), c.create);
router.patch(
  '/staff/:id',
  validate(v.id, 'params'),
  validate(v.updateStaff),
  can('staff.edit'),
  c.update,
);
router.delete('/staff/:id', validate(v.id, 'params'), can('staff.delete'), c.remove);
module.exports = router;
