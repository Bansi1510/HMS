'use strict';
const h = require('../migrationHelpers');
const { id, uuid, str, int, bool, createdAt, updatedAt, pg } = h;
// RBAC catalogue, level 3 (RIGHT = module + action).
module.exports = {
  async up(qi) {
    await qi.sequelize.transaction(async (tx) => {
      await h.table(qi, tx, 'permission_rights', {
        id,
        organization_id: uuid({ ref: 'organizations' }),
        module_id: uuid({ required: true, ref: 'permission_modules' }),
        action: str(60, { required: true }),
        name: str(120, { required: true }),
        is_enforced: bool({ required: true, default: false }),
        sort_order: int({ required: true, default: 0 }),
        is_active: bool({ required: true, default: true }),
        is_system: bool({ required: true, default: false }),
        created_at: createdAt,
        updated_at: updatedAt,
      });
      await h.index(
        qi,
        tx,
        'permission_rights',
        'permission_rights_uq',
        [h.coalesceZero('organization_id'), 'module_id', 'action'],
        { unique: true },
      );
      await h.index(qi, tx, 'permission_rights', 'permission_rights_module_idx', ['module_id']);
      await h.trigger(
        qi,
        tx,
        'permission_rights',
        'trg_permission_rights_parent',
        'before',
        ['insert', 'update'],
        'rbac_check_parent',
      );
      await h.addUpdatedAtTrigger(qi, 'permission_rights', tx);
      await pg.enableRls(qi, tx, 'permission_rights');
      await pg.createPolicy(qi, tx, 'permission_rights', 'permission_rights_sel', {
        command: 'SELECT',
        using: 'organization_id IS NULL OR organization_id = app_org_id()',
      });
      await pg.createPolicy(qi, tx, 'permission_rights', 'permission_rights_wr', {
        using: 'organization_id = app_org_id()',
        check: 'organization_id = app_org_id()',
      });
    });
  },
  async down(qi) {
    await qi.dropTable('permission_rights', { cascade: true });
  },
};
