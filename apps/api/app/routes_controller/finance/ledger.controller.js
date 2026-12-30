const { handle } = require('../../helpers/handle');
const s = require('./ledger.service');
module.exports = { ledger: handle((req, ctx) => s.ledger(ctx, req.permissions, req.query)) };
