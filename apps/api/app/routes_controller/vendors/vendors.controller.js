const { handle } = require('../../helpers/handle');
const s = require('./vendors.service');
module.exports = {
  list: handle((req, ctx) => s.list(ctx, req.query)),
  get: handle((req, ctx) => s.get(ctx, req.params.id)),
  create: handle((req, ctx) => s.create(ctx, req.body), 201),
  update: handle((req, ctx) => s.update(ctx, req.params.id, req.body)),
  remove: handle((req, ctx) => s.remove(ctx, req.params.id)),
};
