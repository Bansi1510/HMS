'use strict';
const h = require('../migrationHelpers');
const { id, uuid, str, text, bool, createdAt, updatedAt, orgId, createdBy } = h;
module.exports = {
  async up(qi) {
    await qi.sequelize.transaction(async (tx) => {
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
      await h.addUpdatedAtTrigger(qi, 'roles', tx);
      await h.enableTenantRls(qi, 'roles', tx);
    });
  },
  async down(qi) {
    await qi.dropTable('roles', { cascade: true });
  },
};
