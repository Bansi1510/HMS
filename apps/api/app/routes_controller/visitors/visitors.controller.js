const { handle } = require('../../helpers/handle');
const s = require('./visitors.service');
module.exports = {
  list: handle((req, ctx) => s.list(ctx, req.permissions, req.query)),
  create: handle((req, ctx) => s.create(ctx, req.permissions, req.body), 201),
  approve: handle((req, ctx) => s.approve(ctx, req.permissions, req.params.id, req.body)),
  reject: handle((req, ctx) => s.reject(ctx, req.permissions, req.params.id, req.body)),
  checkIn: handle((req, ctx) => s.checkIn(ctx, req.permissions, req.params.id)),
  checkOut: handle((req, ctx) => s.checkOut(ctx, req.permissions, req.params.id)),
  remove: handle((req, ctx) => s.remove(ctx, req.permissions, req.params.id)),
};
