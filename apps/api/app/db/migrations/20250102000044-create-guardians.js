'use strict';
const h = require('../migrationHelpers');
const { str, text, softTail } = h;
module.exports = {
  async up(qi) {
    await qi.sequelize.transaction(async (tx) => {
      await h.tenantTable(qi, tx, 'guardians', {
        full_name: str(150, { required: true }),
        mobile: str(20, { required: true }),
        email: str(255),
        occupation: str(100),
        address: text(),
        ...softTail,
      });
      await h.index(qi, tx, 'guardians', 'guardians_mobile_idx', ['organization_id', 'mobile'], {
        where: h.live,
      });
      await h.addUpdatedAtTrigger(qi, 'guardians', tx);
      await h.enableTenantRls(qi, 'guardians', tx);
    });
  },
  async down(qi) {
    await qi.dropTable('guardians', { cascade: true });
  },
};
