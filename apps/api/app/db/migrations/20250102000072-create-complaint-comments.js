'use strict';
const h = require('../migrationHelpers');
const { uuid, str, text, bool, createdAt, createdBy } = h;
// Timeline of a complaint: comments and system notes for every status change. Append-only (no update, no delete).
module.exports = {
  async up(qi) {
    await qi.sequelize.transaction(async (tx) => {
      await h.tenantTable(
        qi,
        tx,
        'complaint_comments',
        {
          complaint_id: uuid({ required: true }),
          author_user_id: createdBy,
          kind: str(10, { required: true, default: 'comment' }),
          body: text({ required: true }),
          is_internal: bool({ required: true, default: false }),
          created_at: createdAt,
        },
        {
          checks: [['kind', ['comment', 'system']]],
          fks: [{ fields: ['organization_id', 'complaint_id'], table: 'complaints' }],
        },
      );
      await h.index(qi, tx, 'complaint_comments', 'complaint_comment_idx', [
        'organization_id',
        'complaint_id',
        'created_at',
      ]);
      await h.makeImmutable(qi, 'complaint_comments', tx);
      await h.enableTenantRls(qi, 'complaint_comments', tx);
    });
  },
  async down(qi) {
    await qi.dropTable('complaint_comments', { cascade: true });
  },
};
