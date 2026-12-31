'use strict';
const h = require('../migrationHelpers');
const { id, uuid, str, int, createdAt, updatedAt, orgId, pg } = h;
// Membership of a user in an organization. Also owns the organizations.org_select policy, which reads this table.
module.exports = {
  async up(qi) {
    await qi.sequelize.transaction(async (tx) => {
      await h.table(
        qi,
        tx,
        'organization_members',
        {
          id,
          organization_id: orgId,
          user_id: uuid({ required: true, ref: 'users' }),
          member_type: str(20, { required: true }),
          status: str(20, { required: true, default: 'active' }),
          authz_version: int({ required: true, default: 1 }),
          joined_at: createdAt,
          created_at: createdAt,
          updated_at: updatedAt,
        },
        {
          checks: [
            ['member_type', ['owner', 'staff', 'student', 'guardian']],
            ['status', ['active', 'suspended', 'removed']],
          ],
          uniques: [
            ['organization_id', 'id'],
            ['organization_id', 'user_id'],
          ],
        },
      );
      await h.index(qi, tx, 'organization_members', 'organization_members_user_idx', ['user_id']);
      await h.addUpdatedAtTrigger(qi, 'organization_members', tx);

      // organizations: the active org, or (read) any org the user belongs to.
      await pg.createPolicy(qi, tx, 'organizations', 'org_select', {
        command: 'SELECT',
        using:
          'id = app_org_id() OR id IN (SELECT organization_id FROM organization_members WHERE user_id = app_user_id())',
      });
      // organization_members: tenant rows, plus a user may list their own memberships (org switching).
      await pg.enableRls(qi, tx, 'organization_members');
      await pg.createPolicy(qi, tx, 'organization_members', 'om_select', {
        command: 'SELECT',
        using: 'organization_id = app_org_id() OR user_id = app_user_id()',
      });
      await pg.createPolicy(qi, tx, 'organization_members', 'om_write', {
        using: 'organization_id = app_org_id()',
        check: 'organization_id = app_org_id()',
      });
    });
  },
  async down(qi) {
    await qi.sequelize.transaction((tx) => pg.dropPolicy(qi, tx, 'organizations', 'org_select'));
    await qi.dropTable('organization_members', { cascade: true });
  },
};
