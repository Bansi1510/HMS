const { handle } = require('../../helpers/handle');
const s = require('./audit.service');
module.exports = {
  list: handle((req, ctx) => s.list(ctx, req.query)),
  facets: handle((req, ctx) => s.facets(ctx)),
};
