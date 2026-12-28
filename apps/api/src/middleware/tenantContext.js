// Resolves the tenant from the AUTHENTICATED token only; request body/query/headers are never trusted.
// Verifies, on every request, an active membership and an active organization.
const { withUser, applyContext } = require('../db/tenant');
const { OrganizationMember, Organization } = require('../db/models');
const { forbidden, unauthorized } = require('../utils/errors');

module.exports = async function tenantContext(req, _res, next) {
  try {
    const a = req.auth;
    if (!a) throw unauthorized();
    if (!a.organizationId) throw forbidden('No active organization selected');
    const info = await withUser(a.userId, async (ctx) => {
      const m = await OrganizationMember.findOne({
        where: { userId: a.userId, organizationId: a.organizationId, status: 'active' }, transaction: ctx.transaction,
      });
      if (!m) return null;
      await applyContext(ctx.transaction, { organizationId: a.organizationId });
      const org = await Organization.findOne({ where: { id: a.organizationId }, transaction: ctx.transaction });
      return { m, org };
    });
    if (!info || !info.org || info.org.status !== 'active') throw forbidden('Organization access denied');
    req.tenant = {
      organizationId: a.organizationId, userId: a.userId, membershipId: info.m.id, memberType: info.m.memberType,
      orgVersion: info.org.authzVersion, memberVersion: info.m.authzVersion,
    };
    next();
  } catch (e) { next(e); }
};
