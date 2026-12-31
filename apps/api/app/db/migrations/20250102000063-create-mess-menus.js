'use strict';
const h = require('../migrationHelpers');
const { Op, uuid, str, int, createdAt, updatedAt, createdBy } = h;
// Weekly menu per hostel (day_of_week 0-6 x meal).
module.exports = {
  async up(qi) {
    await qi.sequelize.transaction(async (tx) => {
      await h.tenantTable(
        qi,
        tx,
        'mess_menus',
        {
          hostel_id: uuid({ required: true }),
          day_of_week: int({ required: true }),
          meal: str(10, { required: true }),
          items: str(300, { required: true }),
          updated_by: createdBy,
          created_at: createdAt,
          updated_at: updatedAt,
        },
        {
          checks: [
            ['meal', ['breakfast', 'lunch', 'snacks', 'dinner']],
            { fields: ['day_of_week'], where: { day_of_week: { [Op.between]: [0, 6] } } },
          ],
          fks: [{ fields: ['organization_id', 'hostel_id'], table: 'hostels' }],
        },
      );
      await h.index(
        qi,
        tx,
        'mess_menus',
        'mess_menu_slot_uq',
        ['organization_id', 'hostel_id', 'day_of_week', 'meal'],
        { unique: true },
      );
      await h.addUpdatedAtTrigger(qi, 'mess_menus', tx);
      await h.enableTenantRls(qi, 'mess_menus', tx);
    });
  },
  async down(qi) {
    await qi.dropTable('mess_menus', { cascade: true });
  },
};
