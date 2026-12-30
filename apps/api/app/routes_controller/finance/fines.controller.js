const { handle } = require('../../helpers/handle');
const s = require('./fines.service');
module.exports = {
  list: handle((req, ctx) => s.list(ctx, req.permissions, req.query)),
  create: handle((req, ctx) => s.create(ctx, req.permissions, req.body), 201),
  waive: handle((req, ctx) => s.waive(ctx, req.permissions, req.params.id, req.body)),
};
