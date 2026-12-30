const { handle } = require('../../helpers/handle');
const s = require('./expenses.service');
module.exports = {
  list: handle((req, ctx) => s.list(ctx, req.permissions, req.query)),
  create: handle((req, ctx) => s.create(ctx, req.permissions, req.body), 201),
  update: handle((req, ctx) => s.update(ctx, req.permissions, req.params.id, req.body)),
  remove: handle((req, ctx) => s.remove(ctx, req.permissions, req.params.id)),
  approve: handle((req, ctx) => s.approve(ctx, req.permissions, req.params.id, req.body)),
  reject: handle((req, ctx) => s.reject(ctx, req.permissions, req.params.id, req.body)),
};
