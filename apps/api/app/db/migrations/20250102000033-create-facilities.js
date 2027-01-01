'use strict';
const h = require('../migrationHelpers');
const { str, softTail } = h;
module.exports = {
  async up(qi) {
    await qi.sequelize.transaction(async (tx) => {
      await h.tenantTable(
        qi,
        tx,
        'facilities',
        {
          name: str(100, { required: true }),
          scope: str(10, { required: true, default: 'both' }),
          icon: str(40),
          description: str(300),
          status: str(10, { required: true, default: 'active' }),
          ...softTail,
        },
        {
          checks: [
            ['scope', ['hostel', 'room', 'both']],
            ['status', ['active', 'inactive']],
          ],
        },
      );
      await h.index(
        qi,
        tx,
        'facilities',
        'facilities_name_uq',
        ['organization_id', h.lower('name')],
        {
          unique: true,
          where: h.live,
        },
      );
      await h.addUpdatedAtTrigger(qi, 'facilities', tx);
      await h.enableTenantRls(qi, 'facilities', tx);
    });
  },
  async down(qi) {
    await qi.dropTable('facilities', { cascade: true });
  },
};
