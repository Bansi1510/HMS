// Thin HTTP layer: pick inputs off the request, call the service inside a tenant transaction, return the result.
const { handle } = require('../../helpers/handle');
const svc = require('./allocation.service');

module.exports = {
  listAllocations: handle((req, ctx) => svc.listAllocations(ctx, req.permissions, req.query)),
  listTransfers: handle((req, ctx) => svc.listTransfers(ctx, req.permissions, req.query)),
  getAllocation: handle((req, ctx) => svc.getAllocation(ctx, req.permissions, req.params.id)),
  allocate: handle((req, ctx) => svc.allocate(ctx, req.permissions, req.body), 201),
  updateAllocation: handle((req, ctx) =>
    svc.updateAllocation(ctx, req.permissions, req.params.id, req.body),
  ),
  checkIn: handle((req, ctx) => svc.checkIn(ctx, req.permissions, req.params.id)),
  cancel: handle((req, ctx) => svc.cancel(ctx, req.permissions, req.params.id, req.body)),
  vacate: handle((req, ctx) => svc.vacate(ctx, req.permissions, req.params.id, req.body)),
  transfer: handle((req, ctx) => svc.transfer(ctx, req.permissions, req.params.id, req.body), 201),

  listDeposits: handle((req, ctx) => svc.listDeposits(ctx, req.permissions, req.query)),
  getDeposit: handle((req, ctx) => svc.getDeposit(ctx, req.permissions, req.params.id)),
  collect: handle((req, ctx) => svc.collect(ctx, req.permissions, req.body), 201),
  refund: handle((req, ctx) => svc.refund(ctx, req.permissions, req.params.id, req.body), 201),
  forfeit: handle((req, ctx) => svc.forfeit(ctx, req.permissions, req.params.id, req.body), 201),
};
