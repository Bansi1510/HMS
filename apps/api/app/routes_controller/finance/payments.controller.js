const { handle } = require('../../helpers/handle');
const s = require('./payments.service');
module.exports = {
  list: handle((req, ctx) => s.list(ctx, req.permissions, req.query)),
  get: handle((req, ctx) => s.get(ctx, req.permissions, req.params.id)),
  collect: handle((req, ctx) => s.collect(ctx, req.permissions, req.body), 201),
  refund: handle((req, ctx) => s.refund(ctx, req.permissions, req.params.id, req.body), 201),
};
