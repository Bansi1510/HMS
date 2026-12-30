const { FeeCategory, FeeStructure } = require('../../db/models');
const { notFound, conflict } = require('../../../utils/lib/errors');
const { page, like, unique, audit } = require('../../helpers/tenantSql');
const { clean, Op } = require('../../helpers/query');
const { t } = require('./finance.common');

const dto = (c) => ({
  id: c.id,
  name: c.name,
  kind: c.kind,
  status: c.status,
  created_at: c.created_at,
});
async function list(ctx, q) {
  const { limit, off, page: p } = page(q);
  const l = like(q.q);
  const where = clean({ organizationId: ctx.organizationId, status: q.status || undefined });
  if (l) where.name = { [Op.iLike]: l };
  const { rows, count } = await FeeCategory.findAndCountAll({
    where,
    order: [['name', 'ASC']],
    limit,
    offset: off,
    ...t(ctx),
  });
  return { rows: rows.map(dto), meta: { page: p, limit, total: count } };
}
const must = async (ctx, id) => {
  const c = await FeeCategory.findOne({
    where: { id, organizationId: ctx.organizationId },
    ...t(ctx),
  });
  if (!c) throw notFound('Fee category not found');
  return c;
};
async function create(ctx, d) {
  const c = await unique(
    () =>
      FeeCategory.create(
        { organizationId: ctx.organizationId, ...d, createdBy: ctx.userId },
        t(ctx),
      ),
    'A fee category with this name already exists',
  );
  await audit(ctx, 'create', 'fee_category', c.id, null, d);
  return dto(c);
}
async function update(ctx, id, d) {
  const c = await must(ctx, id);
  const before = dto(c);
  await unique(() => c.update(d, t(ctx)), 'A fee category with this name already exists');
  await audit(ctx, 'update', 'fee_category', id, before, d);
  return dto(c);
}
async function remove(ctx, id) {
  const c = await must(ctx, id);
  const used = await FeeStructure.count({
    where: { organizationId: ctx.organizationId, categoryId: id },
    ...t(ctx),
  });
  if (used) throw conflict('This category is used by a fee structure; deactivate it instead');
  await c.destroy(t(ctx));
  await audit(ctx, 'delete', 'fee_category', id, dto(c), null);
  return { id };
}
module.exports = { list, create, update, remove };
