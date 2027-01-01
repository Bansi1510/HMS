const { handle } = require('../../helpers/handle');
const s = require('./complaints.service');
module.exports = {
  list: handle((req, ctx) => s.list(ctx, req.permissions, req.query)),
  summary: handle((req, ctx) => s.summary(ctx, req.permissions, req.query)),
  get: handle((req, ctx) => s.get(ctx, req.permissions, req.params.id)),
  create: handle((req, ctx) => s.create(ctx, req.permissions, req.body), 201),
  update: handle((req, ctx) => s.update(ctx, req.permissions, req.params.id, req.body)),
  assign: handle((req, ctx) => s.assign(ctx, req.permissions, req.params.id, req.body)),
  setStatus: handle((req, ctx) => s.setStatus(ctx, req.permissions, req.params.id, req.body)),
  comment: handle((req, ctx) => s.comment(ctx, req.permissions, req.params.id, req.body), 201),
  cancel: handle((req, ctx) => s.cancel(ctx, req.permissions, req.params.id, req.body)),
  remove: handle((req, ctx) => s.remove(ctx, req.permissions, req.params.id)),
};
