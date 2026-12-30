'use strict';
const h = require('../migrationHelpers');
const { id, uuid, str, text, int, bool, createdAt, updatedAt, orgId, createdBy, ts } = h;
// Organization profile columns, branches, and per-organization menu overrides (College-ERP style Menu Order).
module.exports = {
  async up(qi) {
    await qi.sequelize.transaction(async (tx) => {
      const add = (c, def) => qi.addColumn('organizations', c, def, { transaction: tx });
      await add('logo_file_id', uuid());
      await add('email', str(255));
      await add('phone', str(20));
      await add('address', text());
      await add('city', str(100));
      await add('state', str(100));
      await add('pincode', str(10));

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
        { unique: true, where: h.live },
      );
      await h.addUpdatedAtTrigger(qi, 'branches', tx);
      await h.enableTenantRls(qi, 'branches', tx);

      await h.table(
        qi,
        tx,
        'menu_overrides',
        {
          id,
          organization_id: orgId,
          node_type: str(10, { required: true }),
          node_id: uuid({ required: true }),
          label: str(120),
          icon: str(60),
          sort_order: int(),
          is_active: bool(),
          created_at: createdAt,
          updated_at: updatedAt,
        },
        {
          checks: [['node_type', ['group', 'module']]],
          uniques: [['organization_id', 'node_type', 'node_id']],
        },
      );
      await h.addUpdatedAtTrigger(qi, 'menu_overrides', tx);
      await h.enableTenantRls(qi, 'menu_overrides', tx);
    });
  },
  async down(qi) {
    await qi.dropTable('menu_overrides');
    await qi.dropTable('branches');
    for (const c of ['logo_file_id', 'email', 'phone', 'address', 'city', 'state', 'pincode'])
      await qi.removeColumn('organizations', c);
  },
};
