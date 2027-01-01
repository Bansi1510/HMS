// System Admin organization master: create a new organization (with its owner) and edit its profile.
// Creation runs through the normal registration service (org + owner membership + system roles + main branch + trial), the
// owner account is created here with a one-time system password (shown once, must be changed at first sign-in).
const { User } = require('../../db/models');
const { P } = require('../../db/platform');
const { withTenant } = require('../../db/tenant');
const pwd = require('../../../utils/lib/password');
const { registerOrganization, updateProfile } = require('../organizations/org.service');
const { systemPassword, uniqueUsername } = require('../auth/auth.service');
const { audit } = require('./platform.auth');
const { notFound, unprocessable, conflict } = require('../../../utils/lib/errors');

const logAdmin = (a, action, orgId, detail) =>
  audit({
    adminId: a.adminId,
    action,
    targetType: 'organization',
    targetId: orgId,
    organizationId: orgId,
    detail,
    ip: a.ip,
    requestId: a.requestId,
  });

async function createOrganization(a, d) {
  const { owner, ...org } = d;
  let user = await User.findOne({ where: { mobile: owner.mobile } });
  let credentials = null;
  if (user) {
    const has = await P.OrganizationMember.count({
      where: { userId: user.id, memberType: 'owner' },
    });
    if (has) throw conflict('This mobile number already owns an organization');
  } else {
    const temporaryPassword = systemPassword();
    user = await User.create({
      mobile: owner.mobile,
      name: owner.name,
      email: owner.email || null,
      username: await uniqueUsername(owner.name),
      passwordHash: pwd.hash(temporaryPassword),
      passwordSetAt: new Date(),
      mustChangePassword: true,
    });
    credentials = { username: user.username, temporaryPassword };
  }
  const { organization } = await registerOrganization(user.id, org);
  await logAdmin(a, 'organization.create', organization.id, { name: org.name });
  return {
    organization: { id: organization.id, name: organization.name, slug: organization.slug },
    owner: { id: user.id, name: user.name, mobile: user.mobile },
    credentials,
  };
}

async function updateOrganization(a, id, d) {
  const o = await P.Organization.findByPk(id, { attributes: ['id', 'status'] });
  if (!o) throw notFound('Organization not found');
  if (o.status === 'closed') throw unprocessable('A closed organization cannot be edited');
  const owner = await P.OrganizationMember.findOne({
    where: { organizationId: id, memberType: 'owner', status: 'active' },
    attributes: ['userId'],
    order: [['created_at', 'ASC']],
  });
  if (!owner) throw unprocessable('This organization has no active owner account');
  const out = await withTenant(
    { organizationId: id, userId: owner.userId, impersonatedBy: a.adminId },
    (ctx) => updateProfile(ctx, d),
  );
  await logAdmin(a, 'organization.update', id, d);
  return out;
}

module.exports = { createOrganization, updateOrganization };
