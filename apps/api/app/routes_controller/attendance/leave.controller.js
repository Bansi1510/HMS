const { handle } = require('../../helpers/handle');
const s = require('./leave.service');
module.exports = {
  list: handle((req, ctx) => s.list(ctx, req.permissions, req.query)),
  create: handle((req, ctx) => s.create(ctx, req.permissions, req.body), 201),
  update: handle((req, ctx) => s.update(ctx, req.permissions, req.params.id, req.body)),
  cancel: handle((req, ctx) => s.cancel(ctx, req.permissions, req.params.id, req.body)),
  approve: handle((req, ctx) => s.approve(ctx, req.permissions, req.params.id, req.body)),
  reject: handle((req, ctx) => s.reject(ctx, req.permissions, req.params.id, req.body)),
};
