'use strict';
const { enableTenantRls, addUpdatedAtTrigger } = require('../migrationHelpers');
// bed_allocations: reserve / check-in / vacate. DB-enforced: one live allocation per bed and per student.
module.exports = {
  async up(qi) {
    await qi.sequelize.transaction(async (tx) => {
      const q = (s) => qi.sequelize.query(s, { transaction: tx });
      const base = 'id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization_id uuid NOT NULL REFERENCES organizations(id)';
      await q(`CREATE TABLE bed_allocations (${base}, student_id uuid NOT NULL, bed_id uuid NOT NULL, room_id uuid NOT NULL, hostel_id uuid NOT NULL,
        status varchar(10) NOT NULL CHECK (status IN ('reserved','active','ended','cancelled')),
        start_date date NOT NULL, end_date date, check_in_at timestamptz, check_out_at timestamptz, rent numeric(12,2) NOT NULL DEFAULT 0 CHECK (rent >= 0),
        note varchar(300), end_reason varchar(300), transferred_from_id uuid, created_by uuid REFERENCES users(id),
        created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), UNIQUE (organization_id, id),
        CHECK (end_date IS NULL OR end_date >= start_date),
        FOREIGN KEY (organization_id, student_id) REFERENCES students (organization_id, id),
        FOREIGN KEY (organization_id, bed_id) REFERENCES beds (organization_id, id),
        FOREIGN KEY (organization_id, room_id) REFERENCES rooms (organization_id, id),
        FOREIGN KEY (organization_id, hostel_id) REFERENCES hostels (organization_id, id),
        FOREIGN KEY (organization_id, transferred_from_id) REFERENCES bed_allocations (organization_id, id))`);
      // The invariants that matter, enforced by the database: one live allocation per bed and per student.
      await q("CREATE UNIQUE INDEX alloc_bed_live_uq ON bed_allocations (organization_id, bed_id) WHERE status IN ('reserved','active')");
      await q("CREATE UNIQUE INDEX alloc_student_live_uq ON bed_allocations (organization_id, student_id) WHERE status IN ('reserved','active')");
      await q('CREATE INDEX alloc_hostel_idx ON bed_allocations (organization_id, hostel_id, status, created_at DESC)');
      await q('CREATE INDEX alloc_student_idx ON bed_allocations (organization_id, student_id, created_at DESC)');
      await q(`CREATE FUNCTION alloc_consistency() RETURNS trigger LANGUAGE plpgsql AS $$
        DECLARE b record;
        BEGIN
          SELECT room_id, hostel_id INTO b FROM beds WHERE organization_id = NEW.organization_id AND id = NEW.bed_id;
          IF b.room_id IS DISTINCT FROM NEW.room_id OR b.hostel_id IS DISTINCT FROM NEW.hostel_id THEN RAISE EXCEPTION 'Allocation does not match the bed''s room/hostel' USING ERRCODE = '23514'; END IF;
          IF TG_OP = 'UPDATE' AND (NEW.student_id <> OLD.student_id OR NEW.bed_id <> OLD.bed_id) THEN RAISE EXCEPTION 'Allocation student/bed are immutable' USING ERRCODE = '23514'; END IF;
          IF TG_OP = 'UPDATE' AND OLD.status IN ('ended','cancelled') THEN RAISE EXCEPTION 'A closed allocation cannot change' USING ERRCODE = '23514'; END IF;
          RETURN NEW;
        END $$`);
      await q('CREATE TRIGGER trg_alloc_consistency BEFORE INSERT OR UPDATE ON bed_allocations FOR EACH ROW EXECUTE FUNCTION alloc_consistency()');
      await addUpdatedAtTrigger(qi, 'bed_allocations', tx);
      await enableTenantRls(qi, 'bed_allocations', tx);
    });
  },
  async down(qi) {
    await qi.sequelize.query('DROP TABLE IF EXISTS bed_allocations CASCADE');
    await qi.sequelize.query('DROP FUNCTION IF EXISTS alloc_consistency()');
  },
};
