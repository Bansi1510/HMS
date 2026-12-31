'use strict';
const h = require('../migrationHelpers');
const { id, uuid, str, text, int, bool, createdAt, updatedAt, pg } = h;
// RBAC catalogue, level 2 (MODULE). Also owns rbac_check_parent(), shared with permission_rights.
module.exports = {
  async up(qi) {
    await qi.sequelize.transaction(async (tx) => {
      await h.table(qi, tx, 'permission_modules', {
        id,
        organization_id: uuid({ ref: 'organizations' }),
        group_id: uuid({ required: true, ref: 'permission_groups' }),
        code: str(60, { required: true }),
        name: str(120, { required: true }),
        route_path: str(200),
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
        'permission_modules',
        'permission_modules_uq',
        [h.coalesceZero('organization_id'), 'code'],
        { unique: true },
      );
      await h.index(qi, tx, 'permission_modules', 'permission_modules_group_idx', ['group_id']);
      // A tenant row may only hang under a platform row or a row of the same org (no cross-tenant parents).
      await h.fnCreate(qi, tx, {
        name: 'rbac_check_parent',
        returns: 'trigger',
        language: 'plpgsql',
        body: `DECLARE parent_org uuid; BEGIN
          IF TG_TABLE_NAME = 'permission_modules' THEN SELECT organization_id INTO parent_org FROM permission_groups WHERE id = NEW.group_id;
          ELSE SELECT organization_id INTO parent_org FROM permission_modules WHERE id = NEW.module_id; END IF;
          IF parent_org IS NOT NULL AND parent_org IS DISTINCT FROM NEW.organization_id THEN
            RAISE EXCEPTION 'cross-organization parent reference is not allowed'; END IF;
          RETURN NEW; END`,
      });
      await h.trigger(
        qi,
        tx,
        'permission_modules',
        'trg_permission_modules_parent',
        'before',
        ['insert', 'update'],
        'rbac_check_parent',
      );
      await h.addUpdatedAtTrigger(qi, 'permission_modules', tx);
      await pg.enableRls(qi, tx, 'permission_modules');
      await pg.createPolicy(qi, tx, 'permission_modules', 'permission_modules_sel', {
        command: 'SELECT',
        using: 'organization_id IS NULL OR organization_id = app_org_id()',
      });
      await pg.createPolicy(qi, tx, 'permission_modules', 'permission_modules_wr', {
        using: 'organization_id = app_org_id()',
        check: 'organization_id = app_org_id()',
      });
    });
  },
  async down(qi) {
    await qi.dropTable('permission_modules', { cascade: true });
    // permission_rights (dropped first when rolling back in order) also uses it; the trigger there is gone with its table.
    await qi.sequelize.transaction((tx) => pg.dropFunction(qi, tx, 'rbac_check_parent()'));
  },
};
