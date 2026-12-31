'use strict';
const h = require('../migrationHelpers');
const { uuid, str, softTail } = h;
module.exports = {
  async up(qi) {
    await qi.sequelize.transaction(async (tx) => {
      await h.tenantTable(
        qi,
        tx,
        'buildings',
        {
          hostel_id: uuid({ required: true }),
          code: str(30, { required: true }),
          name: str(150, { required: true }),
          status: str(10, { required: true, default: 'active' }),
          ...softTail,
        },
        {
          checks: [['status', ['active', 'inactive']]],
          fks: [{ fields: ['organization_id', 'hostel_id'], table: 'hostels' }],
        },
      );
      await h.index(
        qi,
        tx,
        'buildings',
        'buildings_code_uq',
        ['organization_id', 'hostel_id', h.lower('code')],
        { unique: true, where: h.live },
      );
      await h.addUpdatedAtTrigger(qi, 'buildings', tx);
      await h.enableTenantRls(qi, 'buildings', tx);
    });
  },
  async down(qi) {
    await qi.dropTable('buildings', { cascade: true });
  },
};
