'use strict';
const h = require('../migrationHelpers');
const { str, softTail } = h;
// What a student can be charged for (rent, mess, maintenance, ...).
module.exports = {
  async up(qi) {
    await qi.sequelize.transaction(async (tx) => {
      await h.tenantTable(
        qi,
        tx,
        'fee_categories',
        {
          name: str(100, { required: true }),
          kind: str(10, { required: true, default: 'recurring' }),
          status: str(10, { required: true, default: 'active' }),
          ...softTail,
        },
        {
          checks: [
            ['kind', ['recurring', 'one_time']],
            ['status', ['active', 'inactive']],
          ],
        },
      );
      await h.index(
        qi,
        tx,
        'fee_categories',
        'fee_categories_name_uq',
        ['organization_id', h.lower('name')],
        {
          unique: true,
          where: h.live,
        },
      );
      await h.addUpdatedAtTrigger(qi, 'fee_categories', tx);
      await h.enableTenantRls(qi, 'fee_categories', tx);
    });
  },
  async down(qi) {
    await qi.dropTable('fee_categories', { cascade: true });
  },
};
