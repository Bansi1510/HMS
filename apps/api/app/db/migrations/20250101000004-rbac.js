'use strict';
const h = require('../migrationHelpers');
const {
  T,
  Op,
  literal,
  id,
  uuid,
  str,
  text,
  int,
  bool,
  json,
  ts,
  createdAt,
  updatedAt,
  orgId,
  createdBy,
  pg,
} = h;
// RBAC: GROUP -> MODULE -> RIGHT catalogue, roles, role grants, user-role assignments, RBAC audit.
const catalogueBase = {
  organization_id: uuid({ ref: 'organizations' }),
};
const catalogueTail = {
  sort_order: int({ required: true, default: 0 }),
  is_active: bool({ required: true, default: true }),
  is_system: bool({ required: true, default: false }),
  created_at: createdAt,
  updated_at: updatedAt,
};

module.exports = {
  async up(qi) {
    await qi.sequelize.transaction(async (tx) => {
      // Authorization cache versions: bump => cached permission sets become unreachable.
      for (const t of ['organizations', 'organization_members'])
        await qi.addColumn(t, 'authz_version', int({ required: true, default: 1 }), {
          transaction: tx,
        });

      // Catalogue tables: organization_id NULL = platform/system row (visible to all, writable only by the owner role).
      const catalogue = async (name, cols, uniqueCols) => {
        await h.table(qi, tx, name, { id, ...catalogueBase, ...cols, ...catalogueTail });
        await h.index(
          qi,
          tx,
          name,
          `${name}_uq`,
          [h.coalesceZero('organization_id'), ...uniqueCols],
          { unique: true },
        );
      };
      await catalogue(
        'permission_groups',
        {
          code: str(60, { required: true }),
          name: str(120, { required: true }),
          icon: str(60),
          description: text(),
        },
        ['code'],
      );
      await catalogue(
        'permission_modules',
        {
          group_id: uuid({ required: true, ref: 'permission_groups' }),
          code: str(60, { required: true }),
          name: str(120, { required: true }),
          route_path: str(200),
          icon: str(60),
          description: text(),
        },
        ['code'],
      );
      await catalogue(
        'permission_rights',
        {
          module_id: uuid({ required: true, ref: 'permission_modules' }),
          action: str(60, { required: true }),
          name: str(120, { required: true }),
          is_enforced: bool({ required: true, default: false }),
        },
        ['module_id', 'action'],
      );
      await h.index(qi, tx, 'permission_modules', 'permission_modules_group_idx', ['group_id']);
      await h.index(qi, tx, 'permission_rights', 'permission_rights_module_idx', ['module_id']);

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
      for (const t of ['permission_modules', 'permission_rights'])
        await h.trigger(
          qi,
          tx,
          t,
          `trg_${t}_parent`,
          'before',
          ['insert', 'update'],
          'rbac_check_parent',
        );

      await h.table(
        qi,
        tx,
        'roles',
        {
          id,
          organization_id: orgId,
          code: str(60, { required: true }),
          name: str(120, { required: true }),
          description: text(),
          is_system: bool({ required: true, default: false }),
          is_protected: bool({ required: true, default: false }),
          grants_all: bool({ required: true, default: false }),
          is_active: bool({ required: true, default: true }),
          cloned_from_role_id: uuid(),
          created_by: createdBy,
          created_at: createdAt,
          updated_at: updatedAt,
        },
        {
          uniques: [
            ['organization_id', 'id'],
            ['organization_id', 'code'],
          ],
        },
      );
      await h.index(qi, tx, 'roles', 'roles_org_name_uq', ['organization_id', h.lower('name')], {
        unique: true,
      });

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

      await h.table(qi, tx, 'rbac_audit_logs', {
        id,
        organization_id: orgId,
        actor_user_id: createdBy,
        action: str(60, { required: true }),
        entity: str(40, { required: true }),
        entity_id: uuid(),
        before: json(),
        after: json(),
        created_at: createdAt,
      });
      await h.index(qi, tx, 'rbac_audit_logs', 'rbac_audit_org_idx', [
        'organization_id',
        h.desc('created_at'),
      ]);

      for (const t of ['permission_groups', 'permission_modules', 'permission_rights', 'roles'])
        await h.addUpdatedAtTrigger(qi, t, tx);
      await h.makeImmutable(qi, 'rbac_audit_logs', tx);

      // RLS: catalogue readable for platform rows + own rows; writes only for own rows.
      for (const t of ['permission_groups', 'permission_modules', 'permission_rights']) {
        await pg.enableRls(qi, tx, t);
        await pg.createPolicy(qi, tx, t, `${t}_sel`, {
          command: 'SELECT',
          using: 'organization_id IS NULL OR organization_id = app_org_id()',
        });
        await pg.createPolicy(qi, tx, t, `${t}_wr`, {
          using: 'organization_id = app_org_id()',
          check: 'organization_id = app_org_id()',
        });
      }
      for (const t of ['roles', 'role_permissions', 'user_roles', 'rbac_audit_logs'])
        await h.enableTenantRls(qi, t, tx);
    });
  },
  async down(qi) {
    for (const t of [
      'rbac_audit_logs',
      'user_roles',
      'role_permissions',
      'roles',
      'permission_rights',
      'permission_modules',
      'permission_groups',
    ])
      await qi.dropTable(t, { cascade: true });
    await qi.sequelize.transaction((tx) => pg.dropFunction(qi, tx, 'rbac_check_parent()'));
    await qi.removeColumn('organization_members', 'authz_version');
    await qi.removeColumn('organizations', 'authz_version');
  },
};
