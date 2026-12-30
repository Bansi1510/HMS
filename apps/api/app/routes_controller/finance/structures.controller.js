const { handle } = require('../../helpers/handle');
const s = require('./structures.service');
module.exports = {
  list: handle((req, ctx) => s.list(ctx, req.permissions, req.query)),
  create: handle((req, ctx) => s.create(ctx, req.permissions, req.body), 201),
  update: handle((req, ctx) => s.update(ctx, req.permissions, req.params.id, req.body)),
  remove: handle((req, ctx) => s.remove(ctx, req.permissions, req.params.id)),
};
