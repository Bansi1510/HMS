const { handle } = require('../../helpers/handle');
const s = require('./assets.service');
module.exports = {
  list: handle((req, ctx) => s.list(ctx, req.permissions, req.query)),
  summary: handle((req, ctx) => s.summary(ctx, req.permissions, req.query)),
  get: handle((req, ctx) => s.get(ctx, req.permissions, req.params.id)),
  create: handle((req, ctx) => s.create(ctx, req.permissions, req.body), 201),
  update: handle((req, ctx) => s.update(ctx, req.permissions, req.params.id, req.body)),
  setStatus: handle((req, ctx) => s.setStatus(ctx, req.permissions, req.params.id, req.body)),
  history: handle((req, ctx) => s.history(ctx, req.permissions, req.params.id)),
  remove: handle((req, ctx) => s.remove(ctx, req.permissions, req.params.id)),
};
