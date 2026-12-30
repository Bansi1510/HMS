// Tenant-scoped repository. Every call needs a ctx from withTenant(); organization_id is
// always injected from ctx (never from caller-supplied values) as defence-in-depth next to RLS.
const { Op } = require('sequelize');

function assertCtx(ctx) {
  if (!ctx || !ctx.organizationId || !ctx.transaction) {
    throw new Error('Tenant context (withTenant) is required for tenant repositories');
  }
}

class BaseRepository {
  constructor(model) {
    this.model = model;
  }

  findById(ctx, id, opts = {}) {
    assertCtx(ctx);
    return this.model.findOne({
      where: { id, organizationId: ctx.organizationId },
      transaction: ctx.transaction,
      ...opts,
    });
  }

  findAll(ctx, { where = {}, ...opts } = {}) {
    assertCtx(ctx);
    return this.model.findAll({
      where: { ...where, organizationId: ctx.organizationId },
      transaction: ctx.transaction,
      ...opts,
    });
  }

  async paginate(
    ctx,
    { where = {}, page = 1, limit = 20, order = [['created_at', 'DESC']], ...opts } = {},
  ) {
    assertCtx(ctx);
    const lim = Math.min(Math.max(Number(limit) || 20, 1), 100);
    const pg = Math.max(Number(page) || 1, 1);
    const { rows, count } = await this.model.findAndCountAll({
      where: { ...where, organizationId: ctx.organizationId },
      order,
      limit: lim,
      offset: (pg - 1) * lim,
      transaction: ctx.transaction,
      ...opts,
    });
    return { rows, meta: { page: pg, limit: lim, total: count } };
  }

  create(ctx, values, opts = {}) {
    assertCtx(ctx);
    return this.model.create(
      { ...values, organizationId: ctx.organizationId },
      { transaction: ctx.transaction, ...opts },
    );
  }

  async update(ctx, id, values) {
    assertCtx(ctx);
    // organizationId can never be reassigned.
    const { organizationId: _ignored, id: _id, ...safe } = values;
    const [n, rows] = await this.model.update(safe, {
      where: { id, organizationId: ctx.organizationId },
      returning: true,
      transaction: ctx.transaction,
    });
    return n ? rows[0] : null;
  }

  destroy(ctx, id) {
    assertCtx(ctx);
    return this.model.destroy({
      where: { id, organizationId: ctx.organizationId },
      transaction: ctx.transaction,
    });
  }

  count(ctx, where = {}) {
    assertCtx(ctx);
    return this.model.count({
      where: { ...where, organizationId: ctx.organizationId },
      transaction: ctx.transaction,
    });
  }
}
module.exports = { BaseRepository, assertCtx, Op };
