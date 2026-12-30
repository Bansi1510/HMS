// Fees & finance: categories, structures, invoices, payments, fines, expenses, ledger.
const express = require('express');
const validate = require('../../middlewares/validate');
const authenticate = require('../../middlewares/authenticate');
const tenantContext = require('../../middlewares/tenantContext');
const requirePermission = require('../../middlewares/requirePermission');
const cat = require('./categories.controller');
const str = require('./structures.controller');
const inv = require('./invoices.controller');
const pay = require('./payments.controller');
const fin = require('./fines.controller');
const exp = require('./expenses.controller');
const led = require('./ledger.controller');
const vCat = require('./categories.validation');
const vStr = require('./structures.validation');
const vInv = require('./invoices.validation');
const vPay = require('./payments.validation');
const vFin = require('./fines.validation');
const vExp = require('./expenses.validation');

const can = (key) => requirePermission(key, { anyScope: true }); // services narrow to the caller's hostels
const orgWide = (key) => requirePermission(key);
const router = express.Router();
router.use(['/fees', '/expenses', '/finance'], authenticate, tenantContext);

// categories (organization-wide)
router.get('/fees/categories', orgWide('fee_category.view'), cat.list);
router.post('/fees/categories', validate(vCat.create), orgWide('fee_category.add'), cat.create);
router.patch(
  '/fees/categories/:id',
  validate(vCat.id, 'params'),
  validate(vCat.update),
  orgWide('fee_category.edit'),
  cat.update,
);
router.delete(
  '/fees/categories/:id',
  validate(vCat.id, 'params'),
  orgWide('fee_category.delete'),
  cat.remove,
);

// structures
router.get('/fees/structures', can('fee_structure.view'), str.list);
router.post('/fees/structures', validate(vStr.create), can('fee_structure.add'), str.create);
router.patch(
  '/fees/structures/:id',
  validate(vStr.id, 'params'),
  validate(vStr.update),
  can('fee_structure.edit'),
  str.update,
);
router.delete(
  '/fees/structures/:id',
  validate(vStr.id, 'params'),
  can('fee_structure.delete'),
  str.remove,
);

// invoices
router.get('/fees/invoices', can('fee_invoice.view'), inv.list);
router.post('/fees/invoices', validate(vInv.create), can('fee_invoice.add'), inv.createManual);
router.post(
  '/fees/invoices/generate',
  validate(vInv.generate),
  can('fee_invoice.add'),
  inv.generate,
); // before /:id
router.get('/fees/invoices/:id', validate(vInv.id, 'params'), can('fee_invoice.view'), inv.get);
router.post(
  '/fees/invoices/:id/cancel',
  validate(vInv.id, 'params'),
  validate(vInv.cancel),
  can('fee_invoice.cancel'),
  inv.cancel,
);

// payments (+ refunds)
router.get('/fees/payments', can('fee_payment.view'), pay.list);
router.post(
  '/fees/payments',
  validate(vPay.collect),
  can('fee_payment.collect_payment'),
  pay.collect,
);
router.get('/fees/payments/:id', validate(vPay.id, 'params'), can('fee_payment.view'), pay.get);
router.post(
  '/fees/payments/:id/refund',
  validate(vPay.id, 'params'),
  validate(vPay.refund),
  can('fee_payment.refund_payment'),
  pay.refund,
);

// fines
router.get('/fees/fines', can('fine.view'), fin.list);
router.post('/fees/fines', validate(vFin.create), can('fine.add'), fin.create);
router.post(
  '/fees/fines/:id/waive',
  validate(vFin.id, 'params'),
  validate(vFin.waive),
  can('fine.waive_fine'),
  fin.waive,
);

// expenses
router.get('/expenses', can('expense.view'), exp.list);
router.post('/expenses', validate(vExp.create), can('expense.add'), exp.create);
router.patch(
  '/expenses/:id',
  validate(vExp.id, 'params'),
  validate(vExp.update),
  can('expense.edit'),
  exp.update,
);
router.delete('/expenses/:id', validate(vExp.id, 'params'), can('expense.delete'), exp.remove);
router.post(
  '/expenses/:id/approve',
  validate(vExp.id, 'params'),
  validate(vExp.decide),
  can('expense.approve'),
  exp.approve,
);
router.post(
  '/expenses/:id/reject',
  validate(vExp.id, 'params'),
  validate(vExp.reject),
  can('expense.reject'),
  exp.reject,
);

// ledger (money in / out)
router.get('/finance/ledger', can('fee_payment.view'), led.ledger);
module.exports = router;
