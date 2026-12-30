'use strict';
const h = require('../migrationHelpers');
const { Op, literal, uuid, str, date, num, ts, createdAt, updatedAt, createdBy, pg } = h;
// bed_allocations: reserve / check-in / vacate. DB-enforced: one live allocation per bed and per student.
const fk = (field, table) => ({ fields: ['organization_id', field], table });
const liveStatus = { status: { [Op.in]: ['reserved', 'active'] } };

module.exports = {
  async up(qi) {
    await qi.sequelize.transaction(async (tx) => {
      await h.tenantTable(
        qi,
        tx,
        'bed_allocations',
        {
          student_id: uuid({ required: true }),
          bed_id: uuid({ required: true }),
          room_id: uuid({ required: true }),
          hostel_id: uuid({ required: true }),
          status: str(10, { required: true }),
          start_date: date({ required: true }),
          end_date: date(),
          check_in_at: ts(),
          check_out_at: ts(),
          rent: num(12, 2, { required: true, default: 0 }),
          note: str(300),
          end_reason: str(300),
          transferred_from_id: uuid(),
          created_by: createdBy,
          created_at: createdAt,
          updated_at: updatedAt,
        },
        {
          checks: [
            ['status', ['reserved', 'active', 'ended', 'cancelled']],
            { fields: ['rent'], where: { rent: { [Op.gte]: 0 } } },
            {
              fields: ['end_date'],
              where: {
                [Op.or]: [{ end_date: null }, { end_date: { [Op.gte]: literal('start_date') } }],
              },
            },
          ],
          fks: [
            fk('student_id', 'students'),
            fk('bed_id', 'beds'),
            fk('room_id', 'rooms'),
            fk('hostel_id', 'hostels'),
            fk('transferred_from_id', 'bed_allocations'),
          ],
        },
      );
      // The invariants that matter, enforced by the database: one live allocation per bed and per student.
      await h.index(qi, tx, 'bed_allocations', 'alloc_bed_live_uq', ['organization_id', 'bed_id'], {
        unique: true,
        where: liveStatus,
      });
      await h.index(
        qi,
        tx,
        'bed_allocations',
        'alloc_student_live_uq',
        ['organization_id', 'student_id'],
        { unique: true, where: liveStatus },
      );
      await h.index(qi, tx, 'bed_allocations', 'alloc_hostel_idx', [
        'organization_id',
        'hostel_id',
        'status',
        h.desc('created_at'),
      ]);
      await h.index(qi, tx, 'bed_allocations', 'alloc_student_idx', [
        'organization_id',
        'student_id',
        h.desc('created_at'),
      ]);
      await h.fnCreate(qi, tx, {
        name: 'alloc_consistency',
        returns: 'trigger',
        language: 'plpgsql',
        body: `DECLARE b record;
        BEGIN
          SELECT room_id, hostel_id INTO b FROM beds WHERE organization_id = NEW.organization_id AND id = NEW.bed_id;
          IF b.room_id IS DISTINCT FROM NEW.room_id OR b.hostel_id IS DISTINCT FROM NEW.hostel_id THEN RAISE EXCEPTION 'Allocation does not match the bed''s room/hostel' USING ERRCODE = '23514'; END IF;
          IF TG_OP = 'UPDATE' AND (NEW.student_id <> OLD.student_id OR NEW.bed_id <> OLD.bed_id) THEN RAISE EXCEPTION 'Allocation student/bed are immutable' USING ERRCODE = '23514'; END IF;
          IF TG_OP = 'UPDATE' AND OLD.status IN ('ended','cancelled') THEN RAISE EXCEPTION 'A closed allocation cannot change' USING ERRCODE = '23514'; END IF;
          RETURN NEW;
        END`,
      });
      await h.trigger(
        qi,
        tx,
        'bed_allocations',
        'trg_alloc_consistency',
        'before',
        ['insert', 'update'],
        'alloc_consistency',
      );
      await h.addUpdatedAtTrigger(qi, 'bed_allocations', tx);
      await h.enableTenantRls(qi, 'bed_allocations', tx);
    });
  },
  async down(qi) {
    await qi.dropTable('bed_allocations', { cascade: true });
    await qi.sequelize.transaction((tx) => pg.dropFunction(qi, tx, 'alloc_consistency()'));
  },
};
