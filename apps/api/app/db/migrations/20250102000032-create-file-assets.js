'use strict';
const h = require('../migrationHelpers');
const {
  T,
  Op,
  literal,
  id,
  uuid,
  str,
  chr,
  text,
  int,
  bool,
  json,
  date,
  num,
  ts,
  col,
  createdAt,
  updatedAt,
  orgId,
  createdBy,
  pg,
} = h;
const gte0 = (f) => ({ fields: [f], where: { [f]: { [Op.gte]: 0 } } });
const money = (o) => num(14, 2, o);
const own = 'organization_id = app_org_id()';
const G = pg.sqlGrant;
module.exports = {
  async up(qi) {
    await qi.sequelize.transaction(async (tx) => {
      await h.table(
        qi,
        tx,
        'file_assets',
        {
          id,
          organization_id: orgId,
          category: str(30, { required: true }),
          public_id: str(300, { required: true, unique: true }),
          resource_type: str(10, { required: true }),
          delivery_type: str(15, { required: true, default: 'authenticated' }),
          format: str(20),
          bytes: col(T.BIGINT, { required: true }),
          original_filename: str(255),
          mime: str(100),
          uploaded_by: createdBy,
          status: str(10, { required: true, default: 'active' }),
          created_at: createdAt,
          deleted_at: ts(),
        },
        {
          checks: [gte0('bytes'), ['status', ['active', 'deleted']]],
          uniques: [['organization_id', 'id']],
        },
      );
      await h.enableTenantRls(qi, 'file_assets', tx);
      await pg.revoke(qi, tx, 'ALL', 'file_assets', 'hms_app');
      await pg.grant(qi, tx, 'SELECT, INSERT', 'file_assets', 'hms_app');
      await pg.grant(qi, tx, 'UPDATE (status, deleted_at)', 'file_assets', 'hms_app');
      await pg.ifRoleExists(qi, tx, 'hms_platform', [G('INSERT', 'file_assets', 'hms_platform')]);
    });
  },
  async down(qi) {
    await qi.dropTable('file_assets', { cascade: true });
  },
};
