'use strict';
const h = require('../migrationHelpers');
const { T, Op, id, uuid, str, text, col, num, createdAt, orgId, softTail, pg } = h;
// Hostel infrastructure: hostels > buildings > floors > rooms > beds, plus room types and facilities.
// All tenant tables: organization_id, RLS, composite FKs (organization_id, id), soft delete (rows are never removed).
const small = (o) => col(T.SMALLINT, o);
const between = (f, lo, hi) => ({ fields: [f], where: { [f]: { [Op.between]: [lo, hi] } } });
const fk = (field, table) => ({ fields: ['organization_id', field], table });
const active = ['status', ['active', 'inactive']];
const status = str(10, { required: true, default: 'active' });

module.exports = {
  async up(qi) {
    await qi.sequelize.transaction(async (tx) => {
      await h.tenantTable(
        qi,
        tx,
        'facilities',
        {
          name: str(100, { required: true }),
          scope: str(10, { required: true, default: 'both' }),
          icon: str(40),
          description: str(300),
          status,
          ...softTail,
        },
        { checks: [['scope', ['hostel', 'room', 'both']], active] },
      );
      await h.index(
        qi,
        tx,
        'facilities',
        'facilities_name_uq',
        ['organization_id', h.lower('name')],
        { unique: true, where: h.live },
      );

      await h.tenantTable(
        qi,
        tx,
        'room_types',
        {
          name: str(100, { required: true }),
          capacity: small({ required: true }),
          base_rent: num(12, 2, { required: true, default: 0 }),
          description: str(300),
          status,
          ...softTail,
        },
        {
          checks: [
            between('capacity', 1, 20),
            { fields: ['base_rent'], where: { base_rent: { [Op.gte]: 0 } } },
            active,
          ],
        },
      );
      await h.index(
        qi,
        tx,
        'room_types',
        'room_types_name_uq',
        ['organization_id', h.lower('name')],
        { unique: true, where: h.live },
      );

      await h.tenantTable(
        qi,
        tx,
        'hostels',
        {
          branch_id: uuid({ required: true }),
          code: str(30, { required: true }),
          name: str(150, { required: true }),
          type: str(10, { required: true }),
          address: text(),
          phone: str(20),
          email: str(255),
          status,
          ...softTail,
        },
        {
          checks: [['type', ['boys', 'girls', 'coed']], active],
          fks: [fk('branch_id', 'branches')],
        },
      );
      await h.index(qi, tx, 'hostels', 'hostels_code_uq', ['organization_id', h.lower('code')], {
        unique: true,
        where: h.live,
      });

      await h.tenantTable(
        qi,
        tx,
        'buildings',
        {
          hostel_id: uuid({ required: true }),
          code: str(30, { required: true }),
          name: str(150, { required: true }),
          status,
          ...softTail,
        },
        { checks: [active], fks: [fk('hostel_id', 'hostels')] },
      );
      await h.index(
        qi,
        tx,
        'buildings',
        'buildings_code_uq',
        ['organization_id', 'hostel_id', h.lower('code')],
        { unique: true, where: h.live },
      );

      await h.tenantTable(
        qi,
        tx,
        'floors',
        {
          hostel_id: uuid({ required: true }),
          building_id: uuid({ required: true }),
          floor_no: small({ required: true }),
          name: str(100, { required: true }),
          status,
          ...softTail,
        },
        {
          checks: [between('floor_no', -5, 100), active],
          fks: [fk('hostel_id', 'hostels'), fk('building_id', 'buildings')],
        },
      );
      await h.index(
        qi,
        tx,
        'floors',
        'floors_no_uq',
        ['organization_id', 'building_id', 'floor_no'],
        { unique: true, where: h.live },
      );

      await h.tenantTable(
        qi,
        tx,
        'rooms',
        {
          hostel_id: uuid({ required: true }),
          building_id: uuid({ required: true }),
          floor_id: uuid({ required: true }),
          room_type_id: uuid({ required: true }),
          room_no: str(30, { required: true }),
          capacity: small({ required: true }),
          status: str(12, { required: true, default: 'available' }),
          notes: str(300),
          ...softTail,
        },
        {
          checks: [
            between('capacity', 1, 20),
            ['status', ['available', 'maintenance', 'inactive']],
          ],
          fks: [
            fk('hostel_id', 'hostels'),
            fk('building_id', 'buildings'),
            fk('floor_id', 'floors'),
            fk('room_type_id', 'room_types'),
          ],
        },
      );
      await h.index(
        qi,
        tx,
        'rooms',
        'rooms_no_uq',
        ['organization_id', 'hostel_id', h.lower('room_no')],
        { unique: true, where: h.live },
      );
      await h.index(qi, tx, 'rooms', 'rooms_floor_idx', ['organization_id', 'floor_id'], {
        where: h.live,
      });

      // 'occupied' / 'reserved' are owned by the allocation module; the infrastructure API only toggles available <-> maintenance.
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
          fks: [fk('hostel_id', 'hostels'), fk('room_id', 'rooms')],
        },
      );
      await h.index(
        qi,
        tx,
        'beds',
        'beds_no_uq',
        ['organization_id', 'room_id', h.lower('bed_no')],
        { unique: true, where: h.live },
      );
      await h.index(qi, tx, 'beds', 'beds_status_idx', ['organization_id', 'hostel_id', 'status'], {
        where: h.live,
      });

      for (const [name, parent, parentTable] of [
        ['hostel_facilities', 'hostel_id', 'hostels'],
        ['room_facilities', 'room_id', 'rooms'],
      ])
        await h.table(
          qi,
          tx,
          name,
          {
            id,
            organization_id: orgId,
            [parent]: uuid({ required: true }),
            facility_id: uuid({ required: true }),
            created_at: createdAt,
          },
          {
            uniques: [['organization_id', parent, 'facility_id']],
            fks: [fk(parent, parentTable), fk('facility_id', 'facilities')],
          },
        );

      // Integrity the application relies on, enforced in the database too:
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

      for (const t of [
        'facilities',
        'room_types',
        'hostels',
        'buildings',
        'floors',
        'rooms',
        'beds',
      ])
        await h.addUpdatedAtTrigger(qi, t, tx);
      for (const t of [
        'facilities',
        'room_types',
        'hostels',
        'buildings',
        'floors',
        'rooms',
        'beds',
        'hostel_facilities',
        'room_facilities',
      ])
        await h.enableTenantRls(qi, t, tx);
    });
  },
  async down(qi) {
    for (const t of [
      'room_facilities',
      'hostel_facilities',
      'beds',
      'rooms',
      'floors',
      'buildings',
      'hostels',
      'room_types',
      'facilities',
    ])
      await qi.dropTable(t, { cascade: true });
    await qi.sequelize.transaction(async (tx) => {
      for (const f of ['beds_capacity_guard()', 'beds_in_use_guard()'])
        await pg.dropFunction(qi, tx, f);
    });
  },
};
