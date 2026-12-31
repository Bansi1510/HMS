'use strict';
const h = require('../migrationHelpers');
const { id, uuid, str, text, int, bool, createdAt, updatedAt, pg } = h;
// RBAC catalogue, level 1 (GROUP). organization_id NULL = platform/system row (visible to all, writable only by the owner role).
module.exports = {
  async up(qi) {
    await qi.sequelize.transaction(async (tx) => {
      await h.table(qi, tx, 'permission_groups', {
        id,
        organization_id: uuid({ ref: 'organizations' }),
        code: str(60, { required: true }),
        name: str(120, { required: true }),
        icon: str(60),
        description: text(),
        sort_order: int({ required: true, default: 0 }),
        is_active: bool({ required: true, default: true }),
        is_system: bool({ required: true, default: false }),
        created_at: createdAt,
        updated_at: updatedAt,
      });
      await h.index(
        qi,
        tx,
        'permission_groups',
        'permission_groups_uq',
        [h.coalesceZero('organization_id'), 'code'],
        { unique: true },
      );
      await h.addUpdatedAtTrigger(qi, 'permission_groups', tx);
      // RLS: catalogue readable for platform rows + own rows; writes only for own rows.
      await pg.enableRls(qi, tx, 'permission_groups');
      await pg.createPolicy(qi, tx, 'permission_groups', 'permission_groups_sel', {
        command: 'SELECT',
        using: 'organization_id IS NULL OR organization_id = app_org_id()',
      });
      await pg.createPolicy(qi, tx, 'permission_groups', 'permission_groups_wr', {
        using: 'organization_id = app_org_id()',
        check: 'organization_id = app_org_id()',
      });
    });
  },
  async down(qi) {
    await qi.dropTable('permission_groups', { cascade: true });
  },
};
