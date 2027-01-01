'use strict';
const h = require('../migrationHelpers');
const { id, str, text, createdAt, updatedAt, orgId, createdBy, ts } = h;
module.exports = {
  async up(qi) {
    await qi.sequelize.transaction(async (tx) => {
      await h.table(
        qi,
        tx,
        'branches',
        {
          id,
          organization_id: orgId,
          code: str(30, { required: true }),
          name: str(150, { required: true }),
          address: text(),
          city: str(100),
          state: str(100),
          pincode: str(10),
          phone: str(20),
          email: str(255),
          status: str(20, { required: true, default: 'active' }),
          created_by: createdBy,
          created_at: createdAt,
          updated_at: updatedAt,
          deleted_at: ts(),
        },
        { checks: [['status', ['active', 'inactive']]], uniques: [['organization_id', 'id']] },
      );
      await h.index(
        qi,
        tx,
        'branches',
        'branches_org_code_uq',
        ['organization_id', h.lower('code')],
        {
          unique: true,
          where: h.live,
        },
      );
      await h.addUpdatedAtTrigger(qi, 'branches', tx);
      await h.enableTenantRls(qi, 'branches', tx);
    });
  },
  async down(qi) {
    await qi.dropTable('branches', { cascade: true });
  },
};
