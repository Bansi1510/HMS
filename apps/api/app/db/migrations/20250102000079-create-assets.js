'use strict';
const h = require('../migrationHelpers');
const { Op, uuid, str, text, date, num } = h;
// Fixed assets (beds, fans, fridges, ...) tracked per hostel: where they are, their status and warranty.
module.exports = {
  async up(qi) {
    await qi.sequelize.transaction(async (tx) => {
      await h.tenantTable(
        qi,
        tx,
        'assets',
        {
          hostel_id: uuid({ required: true }),
          room_id: uuid(),
          assigned_staff_id: uuid(),
          vendor_id: uuid(),
          asset_tag: str(30, { required: true }),
          name: str(120, { required: true }),
          category: str(20, { required: true, default: 'other' }),
          serial_no: str(80),
          status: str(12, { required: true, default: 'in_use' }),
          purchase_date: date(),
          purchase_cost: num(12, 2, { required: true, default: 0 }),
          warranty_until: date(),
          notes: text(),
          ...h.softTail,
        },
        {
          checks: [
            [
              'category',
              [
                'furniture',
                'electrical',
                'appliance',
                'kitchen',
                'bedding',
                'it',
                'safety',
                'other',
              ],
            ],
            ['status', ['in_use', 'in_store', 'under_repair', 'disposed']],
            { fields: ['purchase_cost'], where: { purchase_cost: { [Op.gte]: 0 } } },
          ],
          fks: [
            { fields: ['organization_id', 'hostel_id'], table: 'hostels' },
            { fields: ['organization_id', 'room_id'], table: 'rooms' },
            { fields: ['organization_id', 'assigned_staff_id'], table: 'staff_members' },
            { fields: ['organization_id', 'vendor_id'], table: 'vendors' },
          ],
        },
      );
      await h.index(qi, tx, 'assets', 'asset_tag_uq', ['organization_id', h.lower('asset_tag')], {
        unique: true,
        where: h.live,
      });
      await h.index(qi, tx, 'assets', 'asset_hostel_idx', [
        'organization_id',
        'hostel_id',
        'status',
      ]);
      await h.addUpdatedAtTrigger(qi, 'assets', tx);
      await h.enableTenantRls(qi, 'assets', tx);
    });
  },
  async down(qi) {
    await qi.dropTable('assets', { cascade: true });
  },
};
