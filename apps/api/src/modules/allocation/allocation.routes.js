const express = require('express');
const { z } = require('zod');
const asyncHandler = require('../../utils/asyncHandler');
const validate = require('../../middleware/validate');
const authenticate = require('../../middleware/authenticate');
const tenantContext = require('../../middleware/tenantContext');
const requirePermission = require('../../middleware/requirePermission');
const { withTenant } = require('../../db/tenant');
const svc = require('./allocation.service');

const uuid = z.string().uuid();
const idp = z.object({ id: uuid });
const ymd = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD').refine((v) => !Number.isNaN(Date.parse(v)), 'Invalid date');
const money = z.coerce.number().positive().max(10_000_000).refine((n) => Math.round(n * 100) === n * 100 || Math.abs(Math.round(n * 100) - n * 100) < 1e-6, 'At most 2 decimals').transform((n) => n.toFixed(2));
const rent = z.coerce.number().min(0).max(10_000_000).transform((n) => n.toFixed(2));
const reason = z.string().trim().min(5).max(300);
const mode = z.enum(['cash', 'upi', 'bank', 'cheque', 'card']);
const h = (fn, st = 200) => asyncHandler(async (req, res) => res.status(st).json({ success: true, data: await withTenant(req.tenant, (ctx) => fn(req, ctx)) }));
const can = (k) => requirePermission(k, { anyScope: true });
const S = {
  allocate: z.object({ studentId: uuid, bedId: uuid, startDate: ymd.optional(), rent: rent.optional(), note: z.string().trim().max(300).optional() }).strict(),
  patch: z.object({ rent: rent.optional(), note: z.string().trim().max(300).nullable().optional() }).strict().refine((o) => Object.keys(o).length > 0, 'Nothing to update'),
  cancel: z.object({ reason }).strict(), vacate: z.object({ reason, checkOutDate: ymd.optional() }).strict(), transfer: z.object({ bedId: uuid, reason }).strict(),
  collect: z.object({ studentId: uuid, amount: money, mode, reference: z.string().trim().max(100).optional(), note: z.string().trim().max(300).optional() }).strict(),
  refund: z.object({ amount: money, mode, reference: z.string().trim().max(100).optional(), note: z.string().trim().max(300).optional() }).strict(),
  forfeit: z.object({ amount: money, reason }).strict(),
};
const router = express.Router();
router.use(['/allocations', '/deposits'], authenticate, tenantContext);

router.get('/allocations', can('allocation.view'), h((q, c) => svc.listAllocations(c, q.permissions, q.query)));
router.get('/allocations/transfers', can('allocation.view'), h((q, c) => svc.listTransfers(c, q.permissions, q.query)));
router.post('/allocations', validate(S.allocate), can('allocation.allocate_bed'), h((q, c) => svc.allocate(c, q.permissions, q.body), 201));
router.get('/allocations/:id', validate(idp, 'params'), can('allocation.view'), h((q, c) => svc.getAllocation(c, q.permissions, q.params.id)));
router.patch('/allocations/:id', validate(idp, 'params'), validate(S.patch), can('allocation.edit'), h((q, c) => svc.updateAllocation(c, q.permissions, q.params.id, q.body)));
router.post('/allocations/:id/check-in', validate(idp, 'params'), can('allocation.allocate_bed'), h((q, c) => svc.checkIn(c, q.permissions, q.params.id)));
router.post('/allocations/:id/cancel', validate(idp, 'params'), validate(S.cancel), can('allocation.cancel'), h((q, c) => svc.cancel(c, q.permissions, q.params.id, q.body)));
router.post('/allocations/:id/vacate', validate(idp, 'params'), validate(S.vacate), can('allocation.vacate_student'), h((q, c) => svc.vacate(c, q.permissions, q.params.id, q.body)));
router.post('/allocations/:id/transfer', validate(idp, 'params'), validate(S.transfer), can('allocation.transfer_student'), h((q, c) => svc.transfer(c, q.permissions, q.params.id, q.body), 201));

router.get('/deposits', can('deposit.view'), h((q, c) => svc.listDeposits(c, q.permissions, q.query)));
router.post('/deposits', validate(S.collect), can('deposit.add'), h((q, c) => svc.collect(c, q.permissions, q.body), 201));
router.get('/deposits/:id', validate(idp, 'params'), can('deposit.view'), h((q, c) => svc.getDeposit(c, q.permissions, q.params.id)));
router.post('/deposits/:id/refund', validate(idp, 'params'), validate(S.refund), can('deposit.refund_payment'), h((q, c) => svc.refund(c, q.permissions, q.params.id, q.body), 201));
router.post('/deposits/:id/forfeit', validate(idp, 'params'), validate(S.forfeit), can('deposit.edit'), h((q, c) => svc.forfeit(c, q.permissions, q.params.id, q.body), 201));
module.exports = router;
