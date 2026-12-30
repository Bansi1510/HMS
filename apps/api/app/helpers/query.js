// Small helpers for building Sequelize `where` objects.
const { Op } = require('sequelize');
/** Drops undefined keys (Sequelize rejects them). */
const clean = (o) =>
  Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== null));
/** Hostel-scope filter: ids = the hostels a role holds a right for. */
const inScope = (ids) => ({ [Op.in]: ids });
const { notFound } = require('../../utils/lib/errors');
/** Soft-deletes (paranoid) one tenant row; 404 when it does not exist. */
async function destroyRow(ctx, Model, id, msg = 'Not found', extra = {}) {
  const n = await Model.destroy({
    where: { id, organizationId: ctx.organizationId, ...extra },
    transaction: ctx.transaction,
  });
  if (!n) throw notFound(msg);
}
/** Counts beds (or any model) grouped by a column: { key: n }. */
async function countBy(Model, where, col, ctx) {
  const rows = await Model.findAll({
    attributes: [col, [Model.sequelize.fn('count', Model.sequelize.col('id')), 'n']],
    where,
    group: [col],
    raw: true,
    transaction: ctx.transaction,
  });
  return Object.fromEntries(rows.map((r) => [r[col], Number(r.n)]));
}
module.exports = { clean, inScope, Op, destroyRow, countBy };
