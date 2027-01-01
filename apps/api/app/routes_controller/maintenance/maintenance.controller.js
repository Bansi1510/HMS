const { handle } = require('../../helpers/handle');
const s = require('./maintenance.service');
module.exports = {
  list: handle((req, ctx) => s.list(ctx, req.permissions, req.query)),
  summary: handle((req, ctx) => s.summary(ctx, req.permissions, req.query)),
  get: handle((req, ctx) => s.get(ctx, req.permissions, req.params.id)),
  create: handle((req, ctx) => s.create(ctx, req.permissions, req.body), 201),
  update: handle((req, ctx) => s.update(ctx, req.permissions, req.params.id, req.body)),
  approve: handle((req, ctx) => s.approve(ctx, req.permissions, req.params.id, req.body)),
  reject: handle((req, ctx) => s.reject(ctx, req.permissions, req.params.id, req.body)),
  start: handle((req, ctx) => s.start(ctx, req.permissions, req.params.id)),
  complete: handle((req, ctx) => s.complete(ctx, req.permissions, req.params.id, req.body)),
  cancel: handle((req, ctx) => s.cancel(ctx, req.permissions, req.params.id, req.body)),
  remove: handle((req, ctx) => s.remove(ctx, req.permissions, req.params.id)),
};
