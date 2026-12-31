'use strict';
const h = require('../migrationHelpers');
const { Op, literal, id, uuid, ts, createdAt, orgId, createdBy } = h;
module.exports = {
  async up(qi) {
    await qi.sequelize.transaction(async (tx) => {
      await h.table(
        qi,
        tx,
        'user_roles',
        {
          id,
          organization_id: orgId,
          membership_id: uuid({ required: true }),
          role_id: uuid({ required: true }),
          hostel_id: uuid(),
          starts_at: createdAt,
          ends_at: ts(),
          assigned_by: createdBy,
          assigned_at: createdAt,
          revoked_at: ts(),
          revoked_by: createdBy,
        },
        {
          fks: [
            { fields: ['organization_id', 'membership_id'], table: 'organization_members' },
            { fields: ['organization_id', 'role_id'], table: 'roles' },
          ],
          checks: [
            {
              name: 'user_roles_ends_after_start',
              fields: ['ends_at'],
              where: {
                [Op.or]: [{ ends_at: null }, { ends_at: { [Op.gt]: literal('starts_at') } }],
              },
            },
          ],
        },
      );
      await h.index(
        qi,
        tx,
        'user_roles',
        'user_roles_active_uq',
        ['membership_id', 'role_id', h.coalesceZero('hostel_id')],
        { unique: true, where: { revoked_at: null } },
      );
      await h.index(
        qi,
        tx,
        'user_roles',
        'user_roles_member_idx',
        ['organization_id', 'membership_id'],
        { where: { revoked_at: null } },
      );
      await h.enableTenantRls(qi, 'user_roles', tx);
    });
  },
  async down(qi) {
    await qi.dropTable('user_roles', { cascade: true });
  },
};
