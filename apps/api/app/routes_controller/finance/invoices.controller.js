const { handle } = require('../../helpers/handle');
const s = require('./invoices.service');
module.exports = {
  list: handle((req, ctx) => s.list(ctx, req.permissions, req.query)),
  get: handle((req, ctx) => s.get(ctx, req.permissions, req.params.id)),
  createManual: handle((req, ctx) => s.createManual(ctx, req.permissions, req.body), 201),
  generate: handle((req, ctx) => s.generate(ctx, req.permissions, req.body), 201),
  cancel: handle((req, ctx) => s.cancel(ctx, req.permissions, req.params.id, req.body)),
};
