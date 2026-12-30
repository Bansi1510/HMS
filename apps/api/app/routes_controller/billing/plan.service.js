// Plan features + limits. Controllers never hardcode limits: every cap comes from plan_features.
const {
  Branch,
  OrganizationMember,
  OrganizationSubscription,
  PlanFeature,
} = require('../../db/models');
const { ALWAYS_ON_GROUPS } = require('@hms/shared');
const { AppError } = require('../../../utils/lib/errors');

const TTL = 60_000;
const cache = new Map(); // planId -> { exp, features }
const clearPlanCache = () => cache.clear();

/** features: { flags: {key: bool}, limits: {key: number|null(unlimited)} } — read as the tenant runtime role (plans are public to tenants). */
async function loadFeatures(planId, M = { PlanFeature }, transaction) {
  const hit = cache.get(planId);
  if (hit && hit.exp > Date.now() && !transaction) return hit.features;
  const rows = await (M.PlanFeature || PlanFeature).findAll({ where: { planId }, transaction });
  const features = { flags: {}, limits: {} };
  for (const r of rows) {
    if (r.kind === 'flag') features.flags[r.featureKey] = !!r.boolValue;
    else features.limits[r.featureKey] = r.intValue;
  }
  cache.set(planId, { exp: Date.now() + TTL, features });
  return features;
}
/** Groups the plan allows (always-on groups + `group.<code>` flags). Used to cut down RBAC permissions. */
const allowedGroups = (features) =>
  new Set([
    ...ALWAYS_ON_GROUPS,
    ...Object.entries(features.flags)
      .filter(([k, v]) => v && k.startsWith('group.'))
      .map(([k]) => k.slice(6)),
  ]);

// How much of each limited resource an org uses today. Later phases register their counters here.
const usage = {
  max_branches: (ctx) =>
    Branch.count({ where: { organizationId: ctx.organizationId }, transaction: ctx.transaction }),
  max_users: (ctx) =>
    OrganizationMember.count({
      where: { organizationId: ctx.organizationId, status: 'active' },
      transaction: ctx.transaction,
    }),
};
const registerUsage = (key, fn) => {
  usage[key] = fn;
};

/**
 * Throws PLAN_LIMIT_REACHED if `adding` more of `key` would exceed the org's plan.
 * Locks the subscription row first, so two concurrent creates cannot both squeeze under the limit.
 */
async function assertWithinLimit(ctx, key, adding = 1) {
  const sub = await OrganizationSubscription.findOne({
    where: { organizationId: ctx.organizationId },
    attributes: ['planId'],
    order: [['created_at', 'DESC']],
    transaction: ctx.transaction,
    lock: ctx.transaction.LOCK.UPDATE,
  });
  if (!sub) throw new AppError(402, 'SUBSCRIPTION_REQUIRED', 'No active subscription');
  const f = await loadFeatures(sub.planId, undefined, ctx.transaction);
  if (!(key in f.limits))
    throw new AppError(
      403,
      'PLAN_LIMIT_REACHED',
      `Your plan does not include ${key.replace('max_', '')}`,
      { key },
    );
  const limit = f.limits[key];
  if (limit === null) return; // unlimited
  const used = usage[key] ? await usage[key](ctx) : 0;
  if (used + adding > limit)
    throw new AppError(
      403,
      'PLAN_LIMIT_REACHED',
      `Plan limit reached: ${used}/${limit} ${key.replace('max_', '')}. Upgrade your plan to add more.`,
      { key, used, limit },
    );
}
/** Usage vs limits for the subscription screen and downgrade checks. */
async function usageSummary(ctx, planId) {
  const f = await loadFeatures(planId, undefined, ctx.transaction);
  const out = {};
  for (const [key, limit] of Object.entries(f.limits))
    out[key] = { limit, used: usage[key] ? await usage[key](ctx) : null };
  return out;
}
/** Which limits would a candidate plan violate with today's usage? (blocks downgrades) */
async function violations(ctx, targetPlanId) {
  const f = await loadFeatures(targetPlanId, undefined, ctx.transaction);
  const bad = [];
  for (const [key, limit] of Object.entries(f.limits)) {
    if (limit === null || !usage[key]) continue;
    const used = await usage[key](ctx);
    if (used > limit) bad.push({ key, used, limit });
  }
  return bad;
}
module.exports = {
  loadFeatures,
  allowedGroups,
  assertWithinLimit,
  usageSummary,
  violations,
  registerUsage,
  clearPlanCache,
  usage,
};
