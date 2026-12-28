'use strict';
const { enableTenantRls, addUpdatedAtTrigger } = require('../migrationHelpers');
// Hostel infrastructure: hostels > buildings > floors > rooms > beds, plus room types and facilities.
// All tenant tables: organization_id, RLS, composite FKs (organization_id, id), soft delete (rows are never removed).
module.exports = {
  async up(qi) {
    await qi.sequelize.transaction(async (tx) => {
      const q = (s) => qi.sequelize.query(s, { transaction: tx });
      const base = `id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization_id uuid NOT NULL REFERENCES organizations(id)`;
      const tail = `created_by uuid REFERENCES users(id), created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), deleted_at timestamptz, UNIQUE (organization_id, id)`;

      await q(`CREATE TABLE facilities (${base}, name varchar(100) NOT NULL, scope varchar(10) NOT NULL DEFAULT 'both' CHECK (scope IN ('hostel','room','both')),
        icon varchar(40), description varchar(300), status varchar(10) NOT NULL DEFAULT 'active' CHECK (status IN ('active','inactive')), ${tail})`);
      await q('CREATE UNIQUE INDEX facilities_name_uq ON facilities (organization_id, lower(name)) WHERE deleted_at IS NULL');

      await q(`CREATE TABLE room_types (${base}, name varchar(100) NOT NULL, capacity smallint NOT NULL CHECK (capacity BETWEEN 1 AND 20),
        base_rent numeric(12,2) NOT NULL DEFAULT 0 CHECK (base_rent >= 0), description varchar(300),
        status varchar(10) NOT NULL DEFAULT 'active' CHECK (status IN ('active','inactive')), ${tail})`);
      await q('CREATE UNIQUE INDEX room_types_name_uq ON room_types (organization_id, lower(name)) WHERE deleted_at IS NULL');

      await q(`CREATE TABLE hostels (${base}, branch_id uuid NOT NULL, code varchar(30) NOT NULL, name varchar(150) NOT NULL,
        type varchar(10) NOT NULL CHECK (type IN ('boys','girls','coed')), address text, phone varchar(20), email varchar(255),
        status varchar(10) NOT NULL DEFAULT 'active' CHECK (status IN ('active','inactive')), ${tail},
        FOREIGN KEY (organization_id, branch_id) REFERENCES branches (organization_id, id))`);
      await q('CREATE UNIQUE INDEX hostels_code_uq ON hostels (organization_id, lower(code)) WHERE deleted_at IS NULL');

      await q(`CREATE TABLE buildings (${base}, hostel_id uuid NOT NULL, code varchar(30) NOT NULL, name varchar(150) NOT NULL,
        status varchar(10) NOT NULL DEFAULT 'active' CHECK (status IN ('active','inactive')), ${tail},
        FOREIGN KEY (organization_id, hostel_id) REFERENCES hostels (organization_id, id))`);
      await q('CREATE UNIQUE INDEX buildings_code_uq ON buildings (organization_id, hostel_id, lower(code)) WHERE deleted_at IS NULL');

      await q(`CREATE TABLE floors (${base}, hostel_id uuid NOT NULL, building_id uuid NOT NULL, floor_no smallint NOT NULL CHECK (floor_no BETWEEN -5 AND 100),
        name varchar(100) NOT NULL, status varchar(10) NOT NULL DEFAULT 'active' CHECK (status IN ('active','inactive')), ${tail},
        FOREIGN KEY (organization_id, hostel_id) REFERENCES hostels (organization_id, id),
        FOREIGN KEY (organization_id, building_id) REFERENCES buildings (organization_id, id))`);
      await q('CREATE UNIQUE INDEX floors_no_uq ON floors (organization_id, building_id, floor_no) WHERE deleted_at IS NULL');

      await q(`CREATE TABLE rooms (${base}, hostel_id uuid NOT NULL, building_id uuid NOT NULL, floor_id uuid NOT NULL, room_type_id uuid NOT NULL,
        room_no varchar(30) NOT NULL, capacity smallint NOT NULL CHECK (capacity BETWEEN 1 AND 20),
        status varchar(12) NOT NULL DEFAULT 'available' CHECK (status IN ('available','maintenance','inactive')), notes varchar(300), ${tail},
        FOREIGN KEY (organization_id, hostel_id) REFERENCES hostels (organization_id, id),
        FOREIGN KEY (organization_id, building_id) REFERENCES buildings (organization_id, id),
        FOREIGN KEY (organization_id, floor_id) REFERENCES floors (organization_id, id),
        FOREIGN KEY (organization_id, room_type_id) REFERENCES room_types (organization_id, id))`);
      await q('CREATE UNIQUE INDEX rooms_no_uq ON rooms (organization_id, hostel_id, lower(room_no)) WHERE deleted_at IS NULL');
      await q('CREATE INDEX rooms_floor_idx ON rooms (organization_id, floor_id) WHERE deleted_at IS NULL');

      // 'occupied' / 'reserved' are owned by the allocation module (Phase 10); the infrastructure API only toggles available <-> maintenance.
      await q(`CREATE TABLE beds (${base}, hostel_id uuid NOT NULL, room_id uuid NOT NULL, bed_no varchar(20) NOT NULL,
        status varchar(12) NOT NULL DEFAULT 'available' CHECK (status IN ('available','occupied','reserved','maintenance')), ${tail},
        FOREIGN KEY (organization_id, hostel_id) REFERENCES hostels (organization_id, id),
        FOREIGN KEY (organization_id, room_id) REFERENCES rooms (organization_id, id))`);
      await q('CREATE UNIQUE INDEX beds_no_uq ON beds (organization_id, room_id, lower(bed_no)) WHERE deleted_at IS NULL');
      await q('CREATE INDEX beds_status_idx ON beds (organization_id, hostel_id, status) WHERE deleted_at IS NULL');

      await q(`CREATE TABLE hostel_facilities (${base}, hostel_id uuid NOT NULL, facility_id uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
        UNIQUE (organization_id, hostel_id, facility_id),
        FOREIGN KEY (organization_id, hostel_id) REFERENCES hostels (organization_id, id),
        FOREIGN KEY (organization_id, facility_id) REFERENCES facilities (organization_id, id))`);
      await q(`CREATE TABLE room_facilities (${base}, room_id uuid NOT NULL, facility_id uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
        UNIQUE (organization_id, room_id, facility_id),
        FOREIGN KEY (organization_id, room_id) REFERENCES rooms (organization_id, id),
        FOREIGN KEY (organization_id, facility_id) REFERENCES facilities (organization_id, id))`);

      // Integrity the application relies on, enforced in the database too:
      // 1) a room never has more live beds than its capacity (room row is locked so concurrent inserts serialize)
      await q(`CREATE FUNCTION beds_capacity_guard() RETURNS trigger LANGUAGE plpgsql AS $$
        DECLARE cap int; used int;
        BEGIN
          SELECT capacity INTO cap FROM rooms WHERE organization_id = NEW.organization_id AND id = NEW.room_id FOR UPDATE;
          SELECT count(*) INTO used FROM beds WHERE organization_id = NEW.organization_id AND room_id = NEW.room_id AND deleted_at IS NULL AND id <> NEW.id;
          IF NEW.deleted_at IS NULL AND used + 1 > cap THEN RAISE EXCEPTION 'Room capacity exceeded' USING ERRCODE = '23514'; END IF;
          RETURN NEW;
        END $$`);
      await q('CREATE TRIGGER trg_beds_capacity BEFORE INSERT ON beds FOR EACH ROW EXECUTE FUNCTION beds_capacity_guard()');
      // 2) a bed in use can never be soft-deleted, and a room/bed keeps its hostel
      await q(`CREATE FUNCTION beds_in_use_guard() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
          IF NEW.deleted_at IS NOT NULL AND OLD.deleted_at IS NULL AND OLD.status IN ('occupied','reserved') THEN RAISE EXCEPTION 'Bed is in use' USING ERRCODE = '23514'; END IF;
          IF NEW.hostel_id <> OLD.hostel_id OR NEW.room_id <> OLD.room_id THEN RAISE EXCEPTION 'Beds cannot be moved' USING ERRCODE = '23514'; END IF;
          RETURN NEW;
        END $$`);
      await q('CREATE TRIGGER trg_beds_in_use BEFORE UPDATE ON beds FOR EACH ROW EXECUTE FUNCTION beds_in_use_guard()');

      for (const t of ['facilities', 'room_types', 'hostels', 'buildings', 'floors', 'rooms', 'beds']) await addUpdatedAtTrigger(qi, t, tx);
      for (const t of ['facilities', 'room_types', 'hostels', 'buildings', 'floors', 'rooms', 'beds', 'hostel_facilities', 'room_facilities']) await enableTenantRls(qi, t, tx);
    });
  },
  async down(qi) {
    for (const t of ['room_facilities', 'hostel_facilities', 'beds', 'rooms', 'floors', 'buildings', 'hostels', 'room_types', 'facilities']) await qi.sequelize.query(`DROP TABLE IF EXISTS ${t} CASCADE`);
    await qi.sequelize.query('DROP FUNCTION IF EXISTS beds_capacity_guard(), beds_in_use_guard()');
  },
};
