// Resolves the tenant from the AUTHENTICATED token only; request body/query/headers are never trusted.
// Verifies, on every request: active membership, active organization, and subscription state.
const { withUser, applyContext } = require('../db/tenant');
const {
  OrganizationMember,
  Organization,
  OrganizationSubscription,
  Plan,
} = require('../db/models');
const models = require('../db/models');
const { snake } = require('../helpers/rowify');
const { forbidden, unauthorized, AppError } = require('../../utils/lib/errors');
const { effectiveStatus } = require('../routes_controller/billing/billing.core');
const plans = require('../routes_controller/billing/plan.service');

const BASE = '/api/v1';
const SUBSCRIPTION_PATH = BASE + '/subscription';
const FULL = new Set(['trialing', 'active']);

/**
 * Subscription gate (enforced on the server, never trusted to the UI):
 *  - trialing/active: full access;  past_due (grace): read-only, except the subscription area;
 *  - expired/cancelled/none: only the subscription area (which includes GET /subscription/organization) and /rbac/me.
 */
function gate(req, status) {
  if (FULL.has(status)) return;
  const url = req.originalUrl.split('?')[0];
  if (url === SUBSCRIPTION_PATH || url.startsWith(SUBSCRIPTION_PATH + '/')) return;
  if (status === 'past_due') {
    if (req.method === 'GET' || req.method === 'HEAD') return;
    throw new AppError(
      402,
      'SUBSCRIPTION_PAST_DUE',
      'Your subscription payment is overdue. The account is read-only until you renew.',
    );
  }
  if (url === BASE + '/rbac/me') return;
  throw new AppError(
    402,
    'SUBSCRIPTION_EXPIRED',
    'Your subscription has expired. Renew to continue.',
  );
}

module.exports = async function tenantContext(req, _res, next) {
  try {
    const a = req.auth;
    if (!a) throw unauthorized();
    if (a.mustChangePassword && !a.impersonatedBy)
      throw new AppError(403, 'PASSWORD_CHANGE_REQUIRED', 'Set your own password to continue');
    if (!a.organizationId) throw forbidden('No active organization selected');
    const info = await withUser(a.userId, async (ctx) => {
      const m = await OrganizationMember.findOne({
        where: { userId: a.userId, organizationId: a.organizationId, status: 'active' },
        transaction: ctx.transaction,
      });
      if (!m) return null;
      await applyContext(ctx.transaction, { organizationId: a.organizationId });
      const org = await Organization.findOne({
        where: { id: a.organizationId },
        transaction: ctx.transaction,
      });
      const subRow = await OrganizationSubscription.findOne({
        where: { organizationId: a.organizationId },
        include: [{ model: Plan, as: 'plan', attributes: ['updated_at'], required: true }],
        order: [['created_at', 'DESC']],
        transaction: ctx.transaction,
      });
      const sub = subRow && {
        ...snake(subRow),
        plan: undefined,
        plan_updated: subRow.plan.updated_at,
      };
      const features = sub ? await plans.loadFeatures(sub.plan_id, models, ctx.transaction) : null;
      return { m, org, sub, features };
    });
    if (!info || !info.org || info.org.status !== 'active')
      throw forbidden('Organization access denied');
    // Super Admin support session (impersonatedBy): skips the subscription lock, plan gating and role permissions.
    const support = !!a.impersonatedBy;
    const status = effectiveStatus(info.sub);
    if (!support) gate(req, status);
    const full = support || FULL.has(status) || status === 'past_due';
    req.tenant = {
      organizationId: a.organizationId,
      userId: a.userId,
      impersonatedBy: a.impersonatedBy || null,
      membershipId: info.m.id,
      memberType: info.m.memberType,
      orgVersion: info.org.authzVersion,
      memberVersion: info.m.authzVersion,
      subscription: { status, planId: info.sub?.plan_id || null },
      // Plan decides which feature groups exist for this org; when lapsed only the subscription area remains.
      allowedGroups: support
        ? null
        : full && info.features
          ? plans.allowedGroups(info.features)
          : new Set(['subscription']),
      planKey: support
        ? 'support'
        : `${info.sub?.plan_id}:${info.sub ? new Date(info.sub.plan_updated).getTime() : 0}:${full ? 'f' : 'r'}`,
    };
    next();
  } catch (e) {
    next(e);
  }
};
