'use strict';
const h = require('../migrationHelpers');
const { id, uuid, str, createdAt, orgId, createdBy, pg } = h;
// room_transfers: immutable record of every bed transfer.
const fk = (field, table) => ({ fields: ['organization_id', field], table });
module.exports = {
  async up(qi) {
    await qi.sequelize.transaction(async (tx) => {
      await h.table(
        qi,
        tx,
        'room_transfers',
        {
          id,
          organization_id: orgId,
          student_id: uuid({ required: true }),
          from_allocation_id: uuid({ required: true }),
          to_allocation_id: uuid({ required: true }),
          from_bed_id: uuid({ required: true }),
          to_bed_id: uuid({ required: true }),
          reason: str(300, { required: true }),
          actor_user_id: createdBy,
          created_at: createdAt,
        },
        {
          fks: [
            fk('student_id', 'students'),
            fk('from_allocation_id', 'bed_allocations'),
            fk('to_allocation_id', 'bed_allocations'),
          ],
        },
      );
      await h.index(qi, tx, 'room_transfers', 'room_transfers_idx', [
        'organization_id',
        'student_id',
        h.desc('created_at'),
      ]);
      await h.makeImmutable(qi, 'room_transfers', tx);
      await pg.revoke(qi, tx, 'UPDATE, DELETE', 'room_transfers', 'hms_app');
      await h.enableTenantRls(qi, 'room_transfers', tx);
    });
  },
  async down(qi) {
    await qi.dropTable('room_transfers', { cascade: true });
  },
};
