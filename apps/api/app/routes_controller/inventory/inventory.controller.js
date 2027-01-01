const { handle } = require('../../helpers/handle');
const s = require('./inventory.service');
module.exports = {
  list: handle((req, ctx) => s.list(ctx, req.permissions, req.query)),
  summary: handle((req, ctx) => s.summary(ctx, req.permissions, req.query)),
  get: handle((req, ctx) => s.get(ctx, req.permissions, req.params.id)),
  create: handle((req, ctx) => s.create(ctx, req.permissions, req.body), 201),
  update: handle((req, ctx) => s.update(ctx, req.permissions, req.params.id, req.body)),
  remove: handle((req, ctx) => s.remove(ctx, req.permissions, req.params.id)),
  stock: handle((req, ctx) => s.stock(ctx, req.permissions, req.params.id, req.body), 201),
  movements: handle((req, ctx) => s.movements(ctx, req.permissions, req.query)),
  reverse: handle((req, ctx) => s.reverse(ctx, req.permissions, req.params.id, req.body), 201),
};
