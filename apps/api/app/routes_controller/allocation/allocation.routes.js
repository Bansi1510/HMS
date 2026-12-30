const express = require('express');
const validate = require('../../middlewares/validate');
const authenticate = require('../../middlewares/authenticate');
const tenantContext = require('../../middlewares/tenantContext');
const requirePermission = require('../../middlewares/requirePermission');
const v = require('./allocation.validation');
const c = require('./allocation.controller');

const can = (key) => requirePermission(key, { anyScope: true }); // the service narrows to the caller's hostels
const router = express.Router();
router.use(['/allocations', '/deposits'], authenticate, tenantContext);

router.get('/allocations', can('allocation.view'), c.listAllocations);
router.get('/allocations/transfers', can('allocation.view'), c.listTransfers); // before /:id
router.post('/allocations', validate(v.allocate), can('allocation.allocate_bed'), c.allocate);
router.get('/allocations/:id', validate(v.id, 'params'), can('allocation.view'), c.getAllocation);
router.patch(
  '/allocations/:id',
  validate(v.id, 'params'),
  validate(v.update),
  can('allocation.edit'),
  c.updateAllocation,
);
router.post(
  '/allocations/:id/check-in',
  validate(v.id, 'params'),
  can('allocation.allocate_bed'),
  c.checkIn,
);
router.post(
  '/allocations/:id/cancel',
  validate(v.id, 'params'),
  validate(v.cancel),
  can('allocation.cancel'),
  c.cancel,
);
router.post(
  '/allocations/:id/vacate',
  validate(v.id, 'params'),
  validate(v.vacate),
  can('allocation.vacate_student'),
  c.vacate,
);
router.post(
  '/allocations/:id/transfer',
  validate(v.id, 'params'),
  validate(v.transfer),
  can('allocation.transfer_student'),
  c.transfer,
);

router.get('/deposits', can('deposit.view'), c.listDeposits);
router.post('/deposits', validate(v.collect), can('deposit.add'), c.collect);
router.get('/deposits/:id', validate(v.id, 'params'), can('deposit.view'), c.getDeposit);
router.post(
  '/deposits/:id/refund',
  validate(v.id, 'params'),
  validate(v.refund),
  can('deposit.refund_payment'),
  c.refund,
);
router.post(
  '/deposits/:id/forfeit',
  validate(v.id, 'params'),
  validate(v.forfeit),
  can('deposit.edit'),
  c.forfeit,
);
module.exports = router;
