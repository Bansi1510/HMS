// The only two PostgreSQL *functions* the app calls. They have no ORM equivalent, so they are invoked through
// the ORM's `fn()` expression on an ordinary model query (no sequelize.query / raw SQL string anywhere in app code).
//   set_config(...)  -> binds the RLS context (app.org_id / app.user_id) to the current transaction
//   next_sequence()  -> gap-free-ish per-organization numbering (SECURITY DEFINER function)
const { fn, literal } = require('sequelize');
const { PermissionGroup, Organization } = require('./models');

/** SET LOCAL equivalent: set_config(name, value, is_local = true). Runs on a seeded, non-tenant catalogue table (always >= 1 row). */
async function setLocal(transaction, name, value) {
  await PermissionGroup.findOne({
    attributes: [[fn('set_config', name, String(value), true), 'v']],
    raw: true,
    transaction,
  });
}
/** Next number for (organization, scope, period). The organization row is always visible inside its own RLS context. */
async function nextSequence(ctx, scope, period) {
  const row = await Organization.findOne({
    where: { id: ctx.organizationId },
    attributes: [[fn('next_sequence', ctx.organizationId, scope, period), 'n']],
    raw: true,
    transaction: ctx.transaction,
  });
  return Number(row.n);
}
/** Platform-wide sequence (no organization), e.g. subscription invoice numbers. `M` is the model set of the calling connection. */
async function nextSequenceGlobal(M, transaction, scope, period) {
  const row = await M.PermissionGroup.findOne({
    attributes: [[fn('next_sequence', literal('NULL::uuid'), scope, period), 'n']],
    raw: true,
    transaction,
  });
  return Number(row.n);
}
module.exports = { nextSequenceGlobal, setLocal, nextSequence };
