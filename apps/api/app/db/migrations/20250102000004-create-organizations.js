'use strict';
const h = require('../migrationHelpers');
const { id, uuid, str, chr, text, int, json, ts, createdAt, updatedAt, pg } = h;
// Tenant root. RLS policies are created in 20250102000005-create-organization-members.js (org_select reads organization_members).
module.exports = {
  async up(qi) {
    await qi.sequelize.transaction(async (tx) => {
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
          authz_version: int({ required: true, default: 1 }),
          logo_file_id: uuid(),
          email: str(255),
          phone: str(20),
          address: text(),
          city: str(100),
          state: str(100),
          pincode: str(10),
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
      await h.addUpdatedAtTrigger(qi, 'organizations', tx);
      await pg.enableRls(qi, tx, 'organizations');
      await pg.createPolicy(qi, tx, 'organizations', 'org_write', {
        using: 'id = app_org_id()',
        check: 'id = app_org_id()',
      });
      await pg.ifRoleExists(qi, tx, 'hms_platform', [
        pg.sqlGrant('UPDATE (status, authz_version, updated_at)', 'organizations', 'hms_platform'),
      ]);
    });
  },
  async down(qi) {
    await qi.dropTable('organizations', { cascade: true });
  },
};
