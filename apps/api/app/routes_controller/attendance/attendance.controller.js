const { handle } = require('../../helpers/handle');
const s = require('./attendance.service');
module.exports = {
  roster: handle((req, ctx) => s.roster(ctx, req.permissions, req.query)),
  mark: handle((req, ctx) => s.mark(ctx, req.permissions, req.body)),
  summary: handle((req, ctx) => s.summary(ctx, req.permissions, req.query)),
  records: handle((req, ctx) => s.records(ctx, req.permissions, req.query)),
};
