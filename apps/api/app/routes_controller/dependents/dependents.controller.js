const { handle } = require('../../helpers/handle');
const s = require('./dependents.service');
module.exports = {
  check: handle((req, ctx) => s.check(ctx, req.permissions, req.params.entity, req.params.id)),
};
