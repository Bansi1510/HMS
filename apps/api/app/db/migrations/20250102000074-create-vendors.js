'use strict';
const h = require('../migrationHelpers');
const { str, text, bool } = h;
// Suppliers the organization buys stock and assets from (organization-wide, not per hostel).
module.exports = {
  async up(qi) {
    await qi.sequelize.transaction(async (tx) => {
      await h.tenantTable(
        qi,
        tx,
        'vendors',
        {
          name: str(120, { required: true }),
          contact_person: str(120),
          mobile: str(20),
          email: str(160),
          address: text(),
          gstin: str(20),
          is_active: bool({ required: true, default: true }),
          ...h.softTail,
        },
        {},
      );
      await h.index(qi, tx, 'vendors', 'vendor_name_uq', ['organization_id', h.lower('name')], {
        unique: true,
        where: h.live,
      });
      await h.addUpdatedAtTrigger(qi, 'vendors', tx);
      await h.enableTenantRls(qi, 'vendors', tx);
    });
  },
  async down(qi) {
    await qi.dropTable('vendors', { cascade: true });
  },
};
