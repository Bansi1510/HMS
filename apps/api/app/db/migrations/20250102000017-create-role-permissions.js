'use strict';
const h = require('../migrationHelpers');
const { id, uuid, createdAt, orgId, createdBy } = h;
module.exports = {
  async up(qi) {
    await qi.sequelize.transaction(async (tx) => {
      await h.table(
        qi,
        tx,
        'role_permissions',
        {
          id,
          organization_id: orgId,
          role_id: uuid({ required: true }),
          right_id: uuid({ required: true, ref: 'permission_rights' }),
          granted_by: createdBy,
          granted_at: createdAt,
        },
        {
          uniques: [['role_id', 'right_id']],
          fks: [{ fields: ['organization_id', 'role_id'], table: 'roles', onDelete: 'CASCADE' }],
        },
      );
      await h.index(qi, tx, 'role_permissions', 'role_permissions_right_idx', ['right_id']);
      await h.enableTenantRls(qi, 'role_permissions', tx);
    });
  },
  async down(qi) {
    await qi.dropTable('role_permissions', { cascade: true });
  },
};
