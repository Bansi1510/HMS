'use strict';
const h = require('../migrationHelpers');
const { uuid, str, bool, ts, createdAt } = h;
module.exports = {
  async up(qi) {
    await qi.sequelize.transaction(async (tx) => {
      await h.tenantTable(
        qi,
        tx,
        'student_guardians',
        {
          student_id: uuid({ required: true }),
          guardian_id: uuid({ required: true }),
          relation: str(30, { required: true }),
          is_primary: bool({ required: true, default: false }),
          is_emergency: bool({ required: true, default: false }),
          created_at: createdAt,
          deleted_at: ts(),
        },
        {
          fks: [
            { fields: ['organization_id', 'student_id'], table: 'students' },
            { fields: ['organization_id', 'guardian_id'], table: 'guardians' },
          ],
        },
      );
      await h.index(
        qi,
        tx,
        'student_guardians',
        'student_guardians_uq',
        ['organization_id', 'student_id', 'guardian_id'],
        { unique: true, where: h.live },
      );
      await h.index(
        qi,
        tx,
        'student_guardians',
        'student_guardians_primary_uq',
        ['organization_id', 'student_id'],
        {
          unique: true,
          where: { is_primary: true, deleted_at: null },
        },
      );
      await h.enableTenantRls(qi, 'student_guardians', tx);
    });
  },
  async down(qi) {
    await qi.dropTable('student_guardians', { cascade: true });
  },
};
