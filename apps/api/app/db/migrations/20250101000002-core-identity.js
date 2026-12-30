'use strict';
const h = require('../migrationHelpers');
const { T, col, id, uuid, str, chr, int, json, ts, createdAt, updatedAt, orgId, pg } = h;
// Global identity (users), organizations, memberships and the audit log.
module.exports = {
  async up(qi) {
    await qi.sequelize.transaction(async (tx) => {
      // app_user_id(): the authenticated user, set per transaction (needed before an organization is chosen).
      await h.fnCreate(qi, tx, {
        name: 'app_user_id',
        returns: 'uuid',
        language: 'sql',
        options: 'STABLE',
        body: "SELECT NULLIF(current_setting('app.user_id', true), '')::uuid",
      });

      await h.table(
        qi,
        tx,
        'users',
        {
          id,
          mobile: str(20, { required: true }),
          name: str(150),
          email: str(255),
          status: str(20, { required: true, default: 'active' }),
          authz_version: int({ required: true, default: 1 }),
          last_login_at: ts(),
          created_at: createdAt,
          updated_at: updatedAt,
          deleted_at: ts(),
        },
        { checks: [['status', ['active', 'blocked']]] },
      );
      await h.index(qi, tx, 'users', 'users_mobile_uq', ['mobile'], {
        unique: true,
        where: h.live,
      });

      await h.table(
        qi,
        tx,
        'organizations',
        {
          id,
          name: str(200, { required: true }),
          slug: str(80, { required: true }),
          status: str(20, { required: true, default: 'pending' }),
          owner_user_id: uuid({ ref: 'users' }),
          timezone: str(60, { required: true, default: 'Asia/Kolkata' }),
          currency: chr(3, { required: true, default: 'INR' }),
          settings: json({ required: true, default: {} }),
          created_at: createdAt,
          updated_at: updatedAt,
          deleted_at: ts(),
        },
        { checks: [['status', ['pending', 'active', 'suspended', 'closed']]] },
      );
      await h.index(qi, tx, 'organizations', 'organizations_slug_uq', ['slug'], {
        unique: true,
        where: h.live,
      });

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

      await h.table(qi, tx, 'audit_logs', {
        id,
        organization_id: orgId,
        actor_user_id: uuid({ ref: 'users' }),
        action: str(100, { required: true }),
        entity: str(80),
        entity_id: str(64),
        diff: json(),
        ip: str(64),
        request_id: str(64),
        created_at: createdAt,
      });
      await h.index(qi, tx, 'audit_logs', 'audit_logs_org_created_idx', [
        'organization_id',
        h.desc('created_at'),
      ]);
      await h.index(qi, tx, 'audit_logs', 'audit_logs_entity_idx', [
        'organization_id',
        'entity',
        'entity_id',
      ]);

      for (const t of ['users', 'organizations', 'organization_members'])
        await h.addUpdatedAtTrigger(qi, t, tx);
      await h.makeImmutable(qi, 'audit_logs', tx);

      // ---- RLS ----
      // organizations: the active org, or (read) any org the user belongs to.
      await pg.enableRls(qi, tx, 'organizations');
      await pg.createPolicy(qi, tx, 'organizations', 'org_select', {
        command: 'SELECT',
        using:
          'id = app_org_id() OR id IN (SELECT organization_id FROM organization_members WHERE user_id = app_user_id())',
      });
      await pg.createPolicy(qi, tx, 'organizations', 'org_write', {
        using: 'id = app_org_id()',
        check: 'id = app_org_id()',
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
      await h.enableTenantRls(qi, 'audit_logs', tx);
    });
  },
  async down(qi) {
    for (const t of ['audit_logs', 'organization_members', 'organizations', 'users'])
      await qi.dropTable(t, { cascade: true });
    await qi.sequelize.transaction((tx) => pg.dropFunction(qi, tx, 'app_user_id()'));
  },
};
