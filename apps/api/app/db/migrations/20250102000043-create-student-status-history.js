'use strict';
const h = require('../migrationHelpers');
const { id, uuid, str, createdAt, orgId, createdBy } = h;
// Append-only record of every student status change.
module.exports = {
  async up(qi) {
    await qi.sequelize.transaction(async (tx) => {
      await h.table(
        qi,
        tx,
        'student_status_history',
        {
          id,
          organization_id: orgId,
          student_id: uuid({ required: true }),
          from_status: str(10),
          to_status: str(10, { required: true }),
          reason: str(300),
          actor_user_id: createdBy,
          created_at: createdAt,
        },
        { fks: [{ fields: ['organization_id', 'student_id'], table: 'students' }] },
      );
      await h.index(qi, tx, 'student_status_history', 'student_status_hist_idx', [
        'organization_id',
        'student_id',
        h.desc('created_at'),
      ]);
      await h.makeImmutable(qi, 'student_status_history', tx);
      await h.enableTenantRls(qi, 'student_status_history', tx);
    });
  },
  async down(qi) {
    await qi.dropTable('student_status_history', { cascade: true });
  },
};
