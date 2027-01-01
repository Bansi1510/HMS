'use strict';
const h = require('../migrationHelpers');
const { uuid, str, softTail, pg } = h;
// 'occupied' / 'reserved' are owned by the allocation module; the infrastructure API only toggles available <-> maintenance.
// Also owns beds_capacity_guard() and beds_in_use_guard().
module.exports = {
  async up(qi) {
    await qi.sequelize.transaction(async (tx) => {
      await h.tenantTable(
        qi,
        tx,
        'beds',
        {
          hostel_id: uuid({ required: true }),
          room_id: uuid({ required: true }),
          bed_no: str(20, { required: true }),
          status: str(12, { required: true, default: 'available' }),
          ...softTail,
        },
        {
          checks: [['status', ['available', 'occupied', 'reserved', 'maintenance']]],
          fks: [
            { fields: ['organization_id', 'hostel_id'], table: 'hostels' },
            { fields: ['organization_id', 'room_id'], table: 'rooms' },
          ],
        },
      );
      await h.index(
        qi,
        tx,
        'beds',
        'beds_no_uq',
        ['organization_id', 'room_id', h.lower('bed_no')],
        {
          unique: true,
          where: h.live,
        },
      );
      await h.index(qi, tx, 'beds', 'beds_status_idx', ['organization_id', 'hostel_id', 'status'], {
        where: h.live,
      });
      // 1) a room never has more live beds than its capacity (room row is locked so concurrent inserts serialize)
      await h.fnCreate(qi, tx, {
        name: 'beds_capacity_guard',
        returns: 'trigger',
        language: 'plpgsql',
        body: `DECLARE cap int; used int;
        BEGIN
          SELECT capacity INTO cap FROM rooms WHERE organization_id = NEW.organization_id AND id = NEW.room_id FOR UPDATE;
          SELECT count(*) INTO used FROM beds WHERE organization_id = NEW.organization_id AND room_id = NEW.room_id AND deleted_at IS NULL AND id <> NEW.id;
          IF NEW.deleted_at IS NULL AND used + 1 > cap THEN RAISE EXCEPTION 'Room capacity exceeded' USING ERRCODE = '23514'; END IF;
          RETURN NEW;
        END`,
      });
      await h.trigger(
        qi,
        tx,
        'beds',
        'trg_beds_capacity',
        'before',
        ['insert'],
        'beds_capacity_guard',
      );
      // 2) a bed in use can never be soft-deleted, and a room/bed keeps its hostel
      await h.fnCreate(qi, tx, {
        name: 'beds_in_use_guard',
        returns: 'trigger',
        language: 'plpgsql',
        body: `BEGIN
          IF NEW.deleted_at IS NOT NULL AND OLD.deleted_at IS NULL AND OLD.status IN ('occupied','reserved') THEN RAISE EXCEPTION 'Bed is in use' USING ERRCODE = '23514'; END IF;
          IF NEW.hostel_id <> OLD.hostel_id OR NEW.room_id <> OLD.room_id THEN RAISE EXCEPTION 'Beds cannot be moved' USING ERRCODE = '23514'; END IF;
          RETURN NEW;
        END`,
      });
      await h.trigger(qi, tx, 'beds', 'trg_beds_in_use', 'before', ['update'], 'beds_in_use_guard');
      await h.addUpdatedAtTrigger(qi, 'beds', tx);
      await h.enableTenantRls(qi, 'beds', tx);
    });
  },
  async down(qi) {
    await qi.dropTable('beds', { cascade: true });
    await qi.sequelize.transaction(async (tx) => {
      for (const f of ['beds_capacity_guard()', 'beds_in_use_guard()'])
        await pg.dropFunction(qi, tx, f);
    });
  },
};
