const { AuditLog } = require('../db/models');
const { assertCtx } = require('../db/repositories/BaseRepository');

/** Append an audit record inside the caller's transaction (so it commits/rolls back with the change). */
function record(ctx, { action, entity, entityId, diff, req }) {
  assertCtx(ctx);
  return AuditLog.create(
    {
      organizationId: ctx.organizationId,
      actorUserId: ctx.userId || null,
      action,
      entity,
      entityId: entityId ? String(entityId) : null,
      // Support sessions: every change made by a Super Admin inside a tenant is stamped with who really did it.
      diff: ctx.impersonatedBy
        ? { ...(diff || {}), impersonatedBy: ctx.impersonatedBy }
        : diff || null,
      ip: req?.ip || null,
      requestId: req?.id || null,
    },
    { transaction: ctx.transaction },
  );
}
module.exports = { record };
