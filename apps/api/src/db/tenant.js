// Tenant-scoped transactions. RLS context is set with set_config(..., is_local=true) so it is
// bound to the transaction and cannot leak across pooled connections (Neon PgBouncer, tx mode).
const { sequelize } = require('./index');

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function applyContext(t, { organizationId, userId }) {
  if (organizationId !== undefined && organizationId !== null) {
    if (!UUID_RE.test(organizationId)) throw new Error('Invalid organization id');
    await sequelize.query("select set_config('app.org_id', :v, true)", { replacements: { v: organizationId }, transaction: t });
  }
  if (userId) {
    if (!UUID_RE.test(userId)) throw new Error('Invalid user id');
    await sequelize.query("select set_config('app.user_id', :v, true)", { replacements: { v: userId }, transaction: t });
  }
}

/**
 * Run fn(ctx) inside a transaction bound to one organization.
 * ctx = { organizationId, userId, transaction }. Repositories require this ctx.
 */
function withTenant({ organizationId, userId, impersonatedBy }, fn) {
  if (!organizationId) throw new Error('withTenant requires organizationId');
  return sequelize.transaction(async (transaction) => {
    await applyContext(transaction, { organizationId, userId });
    return fn({ organizationId, userId, impersonatedBy: impersonatedBy || null, transaction });
  });
}

/** User-scoped transaction without an active org (e.g. listing own memberships at login). */
function withUser(userId, fn) {
  return sequelize.transaction(async (transaction) => {
    await applyContext(transaction, { userId });
    return fn({ organizationId: null, userId, transaction });
  });
}

module.exports = { withTenant, withUser, applyContext, UUID_RE };
