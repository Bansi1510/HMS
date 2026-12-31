'use strict';
const h = require('../migrationHelpers');
const { uuid, str, text, softTail } = h;
module.exports = {
  async up(qi) {
    await qi.sequelize.transaction(async (tx) => {
      await h.tenantTable(
        qi,
        tx,
        'hostels',
        {
          branch_id: uuid({ required: true }),
          code: str(30, { required: true }),
          name: str(150, { required: true }),
          type: str(10, { required: true }),
          address: text(),
          phone: str(20),
          email: str(255),
          status: str(10, { required: true, default: 'active' }),
          ...softTail,
        },
        {
          checks: [
            ['type', ['boys', 'girls', 'coed']],
            ['status', ['active', 'inactive']],
          ],
          fks: [{ fields: ['organization_id', 'branch_id'], table: 'branches' }],
        },
      );
      await h.index(qi, tx, 'hostels', 'hostels_code_uq', ['organization_id', h.lower('code')], {
        unique: true,
        where: h.live,
      });
      await h.addUpdatedAtTrigger(qi, 'hostels', tx);
      await h.enableTenantRls(qi, 'hostels', tx);
    });
  },
  async down(qi) {
    await qi.dropTable('hostels', { cascade: true });
  },
};
