const crypto = require('crypto');
const { sequelize, User, Organization, OrganizationMember } = require('../app/db/models');
const { applyContext } = require('../app/db/tenant');

const ROLLBACK = Symbol('rollback');
/** Run fn inside a transaction that is ALWAYS rolled back, so tests leave no data in Neon. */
async function sandbox(fn) {
  try {
    await sequelize.transaction(async (t) => {
      await fn(t);
      throw ROLLBACK;
    });
  } catch (e) {
    if (e !== ROLLBACK) throw e;
  }
}
const asOrg = (t, organizationId, userId) => applyContext(t, { organizationId, userId });

async function seedTwoOrgs(t) {
  const mk = async (n) => {
    const orgId = crypto.randomUUID();
    await asOrg(t, orgId);
    const user = await User.create(
      { mobile: '+9199' + Math.floor(1e7 + Math.random() * 9e7) + n },
      { transaction: t },
    );
    const org = await Organization.create(
      {
        id: orgId,
        name: 'Org ' + n,
        slug: 'org-' + orgId.slice(0, 8),
        status: 'active',
        ownerUserId: user.id,
      },
      { transaction: t },
    );
    const m = await OrganizationMember.create(
      { organizationId: orgId, userId: user.id, memberType: 'owner' },
      { transaction: t },
    );
    return { orgId, user, org, m };
  };
  const a = await mk(1);
  const b = await mk(2);
  return { a, b };
}
module.exports = { sandbox, asOrg, seedTwoOrgs };
