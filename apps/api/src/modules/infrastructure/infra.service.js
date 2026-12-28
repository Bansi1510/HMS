// Hostel infrastructure (Phase 8). Every query is tenant-scoped twice: RLS (organization_id = app_org_id())
// and an explicit organization_id in each statement. Rows are soft-deleted, never removed.
const { QueryTypes } = require('sequelize');
const { sequelize } = require('../../db/models');
const plans = require('../billing/plan.service');
const auditService = require('../../services/auditService');
/** General audit trail (audit_logs): who changed what, with a before/after diff. */
const audit = (ctx, action, entity, entityId, before, after) => auditService.record(ctx, { action: `${entity}.${action}`, entity, entityId, diff: { before: before || null, after: after || null } });
const { notFound, conflict, unprocessable, forbidden } = require('../../utils/errors');

// Arrays are passed as Postgres array literals ('{a,b}') so they bind to a single ::uuid[] parameter.
const pg = (r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, Array.isArray(v) ? `{${v.join(',')}}` : v]));
const sel = (ctx, sql, r = {}) => sequelize.query(sql, { replacements: { o: ctx.organizationId, ...pg(r) }, type: QueryTypes.SELECT, transaction: ctx.transaction });
const one = async (ctx, sql, r) => (await sel(ctx, sql, r))[0];
const page = (q) => { const limit = Math.min(Math.max(Number(q.limit) || 20, 1), 100); const p = Math.max(Number(q.page) || 1, 1); return { limit, off: (p - 1) * limit, page: p }; };
const like = (q) => (q ? `%${String(q).replace(/[%_\\]/g, '\\$&')}%` : null);
const unique = async (fn, msg) => { try { return await fn(); } catch (e) { if (e.name === 'SequelizeUniqueConstraintError') throw conflict(msg); throw e; } };

// ---- hostel scoping: a role can be held org-wide or for specific hostels (user_roles.hostel_id) ----
/** null => every hostel; otherwise the hostel ids the actor holds `key` for. */
const scopeOf = (perms, key) => (perms.orgWide.has(key) || perms.isOwner ? null : perms.hostelIdsFor(key));
const needHostel = (perms, key, hostelId) => { if (!perms.can(key, { hostelId })) throw forbidden('You do not have permission for this hostel'); };

async function hostelOf(ctx, id) {
  const h = await one(ctx, 'SELECT id, branch_id, name, status FROM hostels WHERE organization_id=:o AND id=:id AND deleted_at IS NULL', { id });
  if (!h) throw notFound('Hostel not found');
  return h;
}
async function softDelete(ctx, table, id, extra = '') {
  const [rows] = await sequelize.query(`UPDATE ${table} SET deleted_at = now() WHERE organization_id=:o AND id=:id AND deleted_at IS NULL ${extra} RETURNING id`,
    { replacements: { o: ctx.organizationId, id }, transaction: ctx.transaction });
  if (!rows.length) throw notFound('Not found');
}
const countOf = async (ctx, sql, r) => (await one(ctx, sql, r)).n;

plans.registerUsage('max_hostels', (ctx) => countOf(ctx, 'SELECT count(*)::int n FROM hostels WHERE organization_id=:o AND deleted_at IS NULL'));
plans.registerUsage('max_beds', (ctx) => countOf(ctx, 'SELECT count(*)::int n FROM beds WHERE organization_id=:o AND deleted_at IS NULL'));

// =============== facilities ===============
const FAC = 'id, name, scope, icon, description, status, created_at';
const listFacilities = async (ctx, q) => {
  const { limit, off, page: p } = page(q); const l = like(q.q);
  const where = "organization_id=:o AND deleted_at IS NULL AND (:l::text IS NULL OR name ILIKE :l) AND (:scope::text IS NULL OR scope = :scope OR scope = 'both')";
  const r = { l, scope: ['hostel', 'room'].includes(q.scope) ? q.scope : null, limit, off };
  return { rows: await sel(ctx, `SELECT ${FAC} FROM facilities WHERE ${where} ORDER BY name LIMIT :limit OFFSET :off`, r), meta: { page: p, limit, total: await countOf(ctx, `SELECT count(*)::int n FROM facilities WHERE ${where}`, r) } };
};
async function createFacility(ctx, d) {
  const f = await unique(() => one(ctx, `INSERT INTO facilities (organization_id, name, scope, icon, description, created_by) VALUES (:o,:name,:scope,:icon,:description,:u) RETURNING ${FAC}`,
    { name: d.name, scope: d.scope || 'both', icon: d.icon || null, description: d.description || null, u: ctx.userId }), 'A facility with this name already exists');
  await audit(ctx, 'create', 'facility', f.id, null, d); return f;
}
async function updateFacility(ctx, id, d) {
  const before = await one(ctx, `SELECT ${FAC} FROM facilities WHERE organization_id=:o AND id=:id AND deleted_at IS NULL`, { id }); if (!before) throw notFound('Facility not found');
  const m = { ...before, ...d };
  const f = await unique(() => one(ctx, `UPDATE facilities SET name=:name, scope=:scope, icon=:icon, description=:description, status=:status WHERE organization_id=:o AND id=:id RETURNING ${FAC}`, { id, ...m }), 'A facility with this name already exists');
  await audit(ctx, 'update', 'facility', id, before, d); return f;
}
async function deleteFacility(ctx, id) { await softDelete(ctx, 'facilities', id); await audit(ctx, 'delete', 'facility', id); return { deleted: true }; }

// =============== room types ===============
const RT = 'id, name, capacity, base_rent, description, status, created_at';
const listRoomTypes = async (ctx, q) => {
  const { limit, off, page: p } = page(q); const l = like(q.q);
  const where = 'organization_id=:o AND deleted_at IS NULL AND (:l::text IS NULL OR name ILIKE :l)';
  return { rows: await sel(ctx, `SELECT ${RT}, (SELECT count(*)::int FROM rooms r WHERE r.organization_id = room_types.organization_id AND r.room_type_id = room_types.id AND r.deleted_at IS NULL) AS rooms FROM room_types WHERE ${where} ORDER BY capacity, name LIMIT :limit OFFSET :off`, { l, limit, off }),
    meta: { page: p, limit, total: await countOf(ctx, `SELECT count(*)::int n FROM room_types WHERE ${where}`, { l }) } };
};
async function createRoomType(ctx, d) {
  const t = await unique(() => one(ctx, `INSERT INTO room_types (organization_id, name, capacity, base_rent, description, created_by) VALUES (:o,:name,:capacity,:baseRent,:description,:u) RETURNING ${RT}`,
    { name: d.name, capacity: d.capacity, baseRent: d.baseRent ?? '0.00', description: d.description || null, u: ctx.userId }), 'A room type with this name already exists');
  await audit(ctx, 'create', 'room_type', t.id, null, d); return t;
}
async function updateRoomType(ctx, id, d) {
  const before = await one(ctx, `SELECT ${RT} FROM room_types WHERE organization_id=:o AND id=:id AND deleted_at IS NULL`, { id }); if (!before) throw notFound('Room type not found');
  const m = { name: d.name ?? before.name, capacity: d.capacity ?? before.capacity, baseRent: d.baseRent ?? before.base_rent, description: d.description ?? before.description, status: d.status ?? before.status };
  const t = await unique(() => one(ctx, `UPDATE room_types SET name=:name, capacity=:capacity, base_rent=:baseRent, description=:description, status=:status WHERE organization_id=:o AND id=:id RETURNING ${RT}`, { id, ...m }), 'A room type with this name already exists');
  await audit(ctx, 'update', 'room_type', id, before, d); return t; // existing rooms keep their own capacity
}
async function deleteRoomType(ctx, id) {
  if (await countOf(ctx, 'SELECT count(*)::int n FROM rooms WHERE organization_id=:o AND room_type_id=:id AND deleted_at IS NULL', { id })) throw unprocessable('Rooms still use this room type');
  await softDelete(ctx, 'room_types', id); await audit(ctx, 'delete', 'room_type', id); return { deleted: true };
}

// =============== hostels ===============
const HC = 'h.id, h.branch_id, b.name AS branch_name, h.code, h.name, h.type, h.address, h.phone, h.email, h.status, h.created_at';
async function listHostels(ctx, perms, q) {
  const ids = scopeOf(perms, 'hostel.view'); const { limit, off, page: p } = page(q); const l = like(q.q);
  const where = `h.organization_id=:o AND h.deleted_at IS NULL AND (:ids::uuid[] IS NULL OR h.id = ANY(:ids::uuid[])) AND (:l::text IS NULL OR h.name ILIKE :l OR h.code ILIKE :l)
    AND (:branch::uuid IS NULL OR h.branch_id = :branch) AND (:status::text IS NULL OR h.status = :status)`;
  const r = { ids, l, branch: q.branchId || null, status: ['active', 'inactive'].includes(q.status) ? q.status : null, limit, off };
  const rows = await sel(ctx, `SELECT ${HC},
      (SELECT count(*)::int FROM rooms x WHERE x.organization_id=h.organization_id AND x.hostel_id=h.id AND x.deleted_at IS NULL) AS rooms,
      (SELECT count(*)::int FROM beds x WHERE x.organization_id=h.organization_id AND x.hostel_id=h.id AND x.deleted_at IS NULL) AS beds,
      (SELECT count(*)::int FROM beds x WHERE x.organization_id=h.organization_id AND x.hostel_id=h.id AND x.deleted_at IS NULL AND x.status='occupied') AS occupied_beds
    FROM hostels h JOIN branches b ON b.organization_id=h.organization_id AND b.id=h.branch_id WHERE ${where} ORDER BY h.name LIMIT :limit OFFSET :off`, r);
  return { rows, meta: { page: p, limit, total: await countOf(ctx, `SELECT count(*)::int n FROM hostels h WHERE ${where}`, r) } };
}
async function getHostel(ctx, perms, id) {
  needHostel(perms, 'hostel.view', id);
  const h = await one(ctx, `SELECT ${HC} FROM hostels h JOIN branches b ON b.organization_id=h.organization_id AND b.id=h.branch_id WHERE h.organization_id=:o AND h.id=:id AND h.deleted_at IS NULL`, { id });
  if (!h) throw notFound('Hostel not found');
  h.facilities = await sel(ctx, 'SELECT f.id, f.name, f.icon FROM hostel_facilities hf JOIN facilities f ON f.organization_id=hf.organization_id AND f.id=hf.facility_id WHERE hf.organization_id=:o AND hf.hostel_id=:id AND f.deleted_at IS NULL ORDER BY f.name', { id });
  h.beds = (await one(ctx, `SELECT count(*)::int total, count(*) FILTER (WHERE status='available')::int available, count(*) FILTER (WHERE status='occupied')::int occupied,
    count(*) FILTER (WHERE status='reserved')::int reserved, count(*) FILTER (WHERE status='maintenance')::int maintenance FROM beds WHERE organization_id=:o AND hostel_id=:id AND deleted_at IS NULL`, { id }));
  return h;
}
async function createHostel(ctx, d) {
  const br = await one(ctx, "SELECT id FROM branches WHERE organization_id=:o AND id=:id AND deleted_at IS NULL AND status='active'", { id: d.branchId }); if (!br) throw notFound('Branch not found');
  await plans.assertWithinLimit(ctx, 'max_hostels', 1);
  const h = await unique(() => one(ctx, 'INSERT INTO hostels (organization_id, branch_id, code, name, type, address, phone, email, created_by) VALUES (:o,:branchId,:code,:name,:type,:address,:phone,:email,:u) RETURNING id',
    { branchId: d.branchId, code: d.code, name: d.name, type: d.type, address: d.address || null, phone: d.phone || null, email: d.email || null, u: ctx.userId }), 'A hostel with this code already exists');
  await audit(ctx, 'create', 'hostel', h.id, null, d); return one(ctx, `SELECT ${HC} FROM hostels h JOIN branches b ON b.organization_id=h.organization_id AND b.id=h.branch_id WHERE h.organization_id=:o AND h.id=:id`, { id: h.id });
}
async function updateHostel(ctx, perms, id, d) {
  needHostel(perms, 'hostel.edit', id);
  const b = await hostelOf(ctx, id); const before = await one(ctx, 'SELECT * FROM hostels WHERE organization_id=:o AND id=:id', { id });
  if (d.branchId && d.branchId !== b.branch_id) { // moving between branches needs org-wide rights
    if (!perms.orgWide.has('hostel.edit') && !perms.isOwner) throw forbidden('Only organization-wide editors can move a hostel between branches');
    if (!(await one(ctx, "SELECT id FROM branches WHERE organization_id=:o AND id=:id AND deleted_at IS NULL AND status='active'", { id: d.branchId }))) throw notFound('Branch not found');
  }
  const m = { branchId: d.branchId ?? before.branch_id, code: d.code ?? before.code, name: d.name ?? before.name, type: d.type ?? before.type, address: d.address ?? before.address, phone: d.phone ?? before.phone, email: d.email ?? before.email, status: d.status ?? before.status };
  if (m.type !== before.type && (await countOf(ctx, "SELECT count(*)::int n FROM beds WHERE organization_id=:o AND hostel_id=:id AND deleted_at IS NULL AND status IN ('occupied','reserved')", { id }))) throw unprocessable('Cannot change the hostel type while beds are occupied or reserved');
  await unique(() => sequelize.query('UPDATE hostels SET branch_id=:branchId, code=:code, name=:name, type=:type, address=:address, phone=:phone, email=:email, status=:status WHERE organization_id=:o AND id=:id',
    { replacements: { o: ctx.organizationId, id, ...m }, transaction: ctx.transaction }), 'A hostel with this code already exists');
  await audit(ctx, 'update', 'hostel', id, before, d); return getHostel(ctx, perms, id);
}
async function deleteHostel(ctx, id) {
  if (await countOf(ctx, 'SELECT count(*)::int n FROM buildings WHERE organization_id=:o AND hostel_id=:id AND deleted_at IS NULL', { id })) throw unprocessable('Remove the hostel\'s buildings first');
  await softDelete(ctx, 'hostels', id); await audit(ctx, 'delete', 'hostel', id); return { deleted: true };
}
async function setFacilities(ctx, table, col, ownerId, facilityIds, scope) {
  const ids = [...new Set(facilityIds)];
  const ok = ids.length ? await sel(ctx, "SELECT id FROM facilities WHERE organization_id=:o AND deleted_at IS NULL AND id = ANY(:ids::uuid[]) AND (scope = :scope OR scope = 'both')", { ids, scope }) : [];
  if (ok.length !== ids.length) throw unprocessable('One or more facilities are invalid for this resource');
  await sequelize.query(`DELETE FROM ${table} WHERE organization_id=:o AND ${col}=:id`, { replacements: { o: ctx.organizationId, id: ownerId }, transaction: ctx.transaction }); // mapping rows only
  for (const f of ids) await sequelize.query(`INSERT INTO ${table} (organization_id, ${col}, facility_id) VALUES (:o,:id,:f)`, { replacements: { o: ctx.organizationId, id: ownerId, f }, transaction: ctx.transaction });
  return { facilityIds: ids };
}
async function setHostelFacilities(ctx, perms, id, facilityIds) {
  needHostel(perms, 'hostel.edit', id); await hostelOf(ctx, id);
  const r = await setFacilities(ctx, 'hostel_facilities', 'hostel_id', id, facilityIds, 'hostel'); await audit(ctx, 'set_facilities', 'hostel', id, null, r); return r;
}

// =============== buildings ===============
const BC = 'b.id, b.hostel_id, h.name AS hostel_name, b.code, b.name, b.status, b.created_at';
async function listBuildings(ctx, perms, q) {
  const ids = scopeOf(perms, 'building.view'); const { limit, off, page: p } = page(q); const l = like(q.q);
  const where = `b.organization_id=:o AND b.deleted_at IS NULL AND (:ids::uuid[] IS NULL OR b.hostel_id = ANY(:ids::uuid[])) AND (:hostel::uuid IS NULL OR b.hostel_id=:hostel) AND (:l::text IS NULL OR b.name ILIKE :l OR b.code ILIKE :l)`;
  const r = { ids, hostel: q.hostelId || null, l, limit, off };
  return { rows: await sel(ctx, `SELECT ${BC} FROM buildings b JOIN hostels h ON h.organization_id=b.organization_id AND h.id=b.hostel_id WHERE ${where} ORDER BY h.name, b.name LIMIT :limit OFFSET :off`, r),
    meta: { page: p, limit, total: await countOf(ctx, `SELECT count(*)::int n FROM buildings b WHERE ${where}`, r) } };
}
const buildingRow = (ctx, id) => one(ctx, `SELECT ${BC} FROM buildings b JOIN hostels h ON h.organization_id=b.organization_id AND h.id=b.hostel_id WHERE b.organization_id=:o AND b.id=:id AND b.deleted_at IS NULL`, { id });
async function createBuilding(ctx, perms, d) {
  needHostel(perms, 'building.add', d.hostelId); await hostelOf(ctx, d.hostelId);
  const b = await unique(() => one(ctx, 'INSERT INTO buildings (organization_id, hostel_id, code, name, created_by) VALUES (:o,:hostelId,:code,:name,:u) RETURNING id', { ...d, u: ctx.userId }), 'A building with this code already exists in the hostel');
  await audit(ctx, 'create', 'building', b.id, null, d); return buildingRow(ctx, b.id);
}
async function updateBuilding(ctx, perms, id, d) {
  const before = await buildingRow(ctx, id); if (!before) throw notFound('Building not found'); needHostel(perms, 'building.edit', before.hostel_id);
  const m = { code: d.code ?? before.code, name: d.name ?? before.name, status: d.status ?? before.status };
  await unique(() => sequelize.query('UPDATE buildings SET code=:code, name=:name, status=:status WHERE organization_id=:o AND id=:id', { replacements: { o: ctx.organizationId, id, ...m }, transaction: ctx.transaction }), 'A building with this code already exists in the hostel');
  await audit(ctx, 'update', 'building', id, before, d); return buildingRow(ctx, id);
}
async function deleteBuilding(ctx, perms, id) {
  const b = await buildingRow(ctx, id); if (!b) throw notFound('Building not found'); needHostel(perms, 'building.delete', b.hostel_id);
  if (await countOf(ctx, 'SELECT count(*)::int n FROM floors WHERE organization_id=:o AND building_id=:id AND deleted_at IS NULL', { id })) throw unprocessable('Remove the building\'s floors first');
  await softDelete(ctx, 'buildings', id); await audit(ctx, 'delete', 'building', id); return { deleted: true };
}

// =============== floors ===============
const FC = 'f.id, f.hostel_id, h.name AS hostel_name, f.building_id, b.name AS building_name, f.floor_no, f.name, f.status';
const floorFrom = 'floors f JOIN hostels h ON h.organization_id=f.organization_id AND h.id=f.hostel_id JOIN buildings b ON b.organization_id=f.organization_id AND b.id=f.building_id';
async function listFloors(ctx, perms, q) {
  const ids = scopeOf(perms, 'floor.view'); const { limit, off, page: p } = page(q);
  const where = 'f.organization_id=:o AND f.deleted_at IS NULL AND (:ids::uuid[] IS NULL OR f.hostel_id = ANY(:ids::uuid[])) AND (:hostel::uuid IS NULL OR f.hostel_id=:hostel) AND (:building::uuid IS NULL OR f.building_id=:building)';
  const r = { ids, hostel: q.hostelId || null, building: q.buildingId || null, limit, off };
  return { rows: await sel(ctx, `SELECT ${FC} FROM ${floorFrom} WHERE ${where} ORDER BY h.name, b.name, f.floor_no LIMIT :limit OFFSET :off`, r), meta: { page: p, limit, total: await countOf(ctx, `SELECT count(*)::int n FROM floors f WHERE ${where}`, r) } };
}
const floorRow = (ctx, id) => one(ctx, `SELECT ${FC} FROM ${floorFrom} WHERE f.organization_id=:o AND f.id=:id AND f.deleted_at IS NULL`, { id });
async function createFloor(ctx, perms, d) {
  const b = await one(ctx, 'SELECT id, hostel_id FROM buildings WHERE organization_id=:o AND id=:id AND deleted_at IS NULL', { id: d.buildingId }); if (!b) throw notFound('Building not found');
  needHostel(perms, 'floor.add', b.hostel_id);
  const f = await unique(() => one(ctx, 'INSERT INTO floors (organization_id, hostel_id, building_id, floor_no, name, created_by) VALUES (:o,:h,:buildingId,:floorNo,:name,:u) RETURNING id', { h: b.hostel_id, buildingId: d.buildingId, floorNo: d.floorNo, name: d.name, u: ctx.userId }), 'This floor number already exists in the building');
  await audit(ctx, 'create', 'floor', f.id, null, d); return floorRow(ctx, f.id);
}
async function updateFloor(ctx, perms, id, d) {
  const before = await floorRow(ctx, id); if (!before) throw notFound('Floor not found'); needHostel(perms, 'floor.edit', before.hostel_id);
  const m = { floorNo: d.floorNo ?? before.floor_no, name: d.name ?? before.name, status: d.status ?? before.status };
  await unique(() => sequelize.query('UPDATE floors SET floor_no=:floorNo, name=:name, status=:status WHERE organization_id=:o AND id=:id', { replacements: { o: ctx.organizationId, id, ...m }, transaction: ctx.transaction }), 'This floor number already exists in the building');
  await audit(ctx, 'update', 'floor', id, before, d); return floorRow(ctx, id);
}
async function deleteFloor(ctx, perms, id) {
  const f = await floorRow(ctx, id); if (!f) throw notFound('Floor not found'); needHostel(perms, 'floor.delete', f.hostel_id);
  if (await countOf(ctx, 'SELECT count(*)::int n FROM rooms WHERE organization_id=:o AND floor_id=:id AND deleted_at IS NULL', { id })) throw unprocessable('Remove the floor\'s rooms first');
  await softDelete(ctx, 'floors', id); await audit(ctx, 'delete', 'floor', id); return { deleted: true };
}

// =============== rooms & beds ===============
const RC = `r.id, r.hostel_id, h.name AS hostel_name, r.building_id, b.name AS building_name, r.floor_id, f.name AS floor_name, f.floor_no, r.room_type_id, t.name AS room_type, r.room_no, r.capacity, r.status, r.notes,
  (SELECT count(*)::int FROM beds x WHERE x.organization_id=r.organization_id AND x.room_id=r.id AND x.deleted_at IS NULL) AS beds,
  (SELECT count(*)::int FROM beds x WHERE x.organization_id=r.organization_id AND x.room_id=r.id AND x.deleted_at IS NULL AND x.status='occupied') AS occupied`;
const roomFrom = `rooms r JOIN hostels h ON h.organization_id=r.organization_id AND h.id=r.hostel_id JOIN buildings b ON b.organization_id=r.organization_id AND b.id=r.building_id
  JOIN floors f ON f.organization_id=r.organization_id AND f.id=r.floor_id JOIN room_types t ON t.organization_id=r.organization_id AND t.id=r.room_type_id`;
const roomRow = (ctx, id) => one(ctx, `SELECT ${RC} FROM ${roomFrom} WHERE r.organization_id=:o AND r.id=:id AND r.deleted_at IS NULL`, { id });
async function listRooms(ctx, perms, q) {
  const ids = scopeOf(perms, 'room.view'); const { limit, off, page: p } = page(q); const l = like(q.q);
  const where = `r.organization_id=:o AND r.deleted_at IS NULL AND (:ids::uuid[] IS NULL OR r.hostel_id = ANY(:ids::uuid[])) AND (:hostel::uuid IS NULL OR r.hostel_id=:hostel) AND (:building::uuid IS NULL OR r.building_id=:building)
    AND (:floor::uuid IS NULL OR r.floor_id=:floor) AND (:type::uuid IS NULL OR r.room_type_id=:type) AND (:status::text IS NULL OR r.status=:status) AND (:l::text IS NULL OR r.room_no ILIKE :l)`;
  const r = { ids, hostel: q.hostelId || null, building: q.buildingId || null, floor: q.floorId || null, type: q.roomTypeId || null, status: ['available', 'maintenance', 'inactive'].includes(q.status) ? q.status : null, l, limit, off };
  return { rows: await sel(ctx, `SELECT ${RC} FROM ${roomFrom} WHERE ${where} ORDER BY h.name, b.name, f.floor_no, r.room_no LIMIT :limit OFFSET :off`, r), meta: { page: p, limit, total: await countOf(ctx, `SELECT count(*)::int n FROM rooms r WHERE ${where}`, r) } };
}
async function getRoom(ctx, perms, id) {
  const r = await roomRow(ctx, id); if (!r) throw notFound('Room not found'); needHostel(perms, 'room.view', r.hostel_id);
  r.facilities = await sel(ctx, 'SELECT f.id, f.name, f.icon FROM room_facilities rf JOIN facilities f ON f.organization_id=rf.organization_id AND f.id=rf.facility_id WHERE rf.organization_id=:o AND rf.room_id=:id AND f.deleted_at IS NULL ORDER BY f.name', { id });
  r.bedList = await sel(ctx, 'SELECT id, bed_no, status FROM beds WHERE organization_id=:o AND room_id=:id AND deleted_at IS NULL ORDER BY length(bed_no), bed_no', { id });
  return r;
}
/** Floor + type validated against each other: the floor fixes hostel & building; the type is a tenant master. */
async function placement(ctx, perms, floorId, roomTypeId, key) {
  const f = await one(ctx, 'SELECT id, hostel_id, building_id FROM floors WHERE organization_id=:o AND id=:id AND deleted_at IS NULL', { id: floorId }); if (!f) throw notFound('Floor not found');
  needHostel(perms, key, f.hostel_id);
  const t = await one(ctx, "SELECT id, capacity FROM room_types WHERE organization_id=:o AND id=:id AND deleted_at IS NULL AND status='active'", { id: roomTypeId }); if (!t) throw notFound('Room type not found');
  return { f, t };
}
async function addBeds(ctx, room, n, startAt = 1) {
  if (!n) return 0;
  await plans.assertWithinLimit(ctx, 'max_beds', n);
  for (let i = 0; i < n; i++) await sequelize.query('INSERT INTO beds (organization_id, hostel_id, room_id, bed_no, created_by) VALUES (:o,:h,:r,:no,:u)', { replacements: { o: ctx.organizationId, h: room.hostel_id, r: room.id, no: String(startAt + i), u: ctx.userId }, transaction: ctx.transaction });
  return n;
}
async function createRoom(ctx, perms, d) {
  const { f, t } = await placement(ctx, perms, d.floorId, d.roomTypeId, 'room.add');
  const capacity = d.capacity ?? t.capacity;
  const r = await unique(() => one(ctx, 'INSERT INTO rooms (organization_id, hostel_id, building_id, floor_id, room_type_id, room_no, capacity, notes, created_by) VALUES (:o,:h,:b,:floorId,:roomTypeId,:roomNo,:capacity,:notes,:u) RETURNING id, hostel_id',
    { h: f.hostel_id, b: f.building_id, floorId: d.floorId, roomTypeId: d.roomTypeId, roomNo: d.roomNo, capacity, notes: d.notes || null, u: ctx.userId }), 'A room with this number already exists in the hostel');
  if (d.createBeds !== false) await addBeds(ctx, r, capacity);
  await audit(ctx, 'create', 'room', r.id, null, { ...d, capacity }); return roomRow(ctx, r.id);
}
/** Create many rooms at once: prefix + numbers from..to (max 100) on one floor. All-or-nothing. */
async function bulkRooms(ctx, perms, d) {
  const { f, t } = await placement(ctx, perms, d.floorId, d.roomTypeId, 'room.add');
  const count = d.to - d.from + 1; const capacity = d.capacity ?? t.capacity;
  if (count < 1 || count > 100) throw unprocessable('A bulk run can create 1 to 100 rooms');
  await plans.assertWithinLimit(ctx, 'max_beds', d.createBeds === false ? 0 : count * capacity);
  const created = [];
  for (let n = d.from; n <= d.to; n++) {
    const roomNo = `${d.prefix || ''}${String(n).padStart(d.pad || 0, '0')}`;
    const r = await unique(() => one(ctx, 'INSERT INTO rooms (organization_id, hostel_id, building_id, floor_id, room_type_id, room_no, capacity, created_by) VALUES (:o,:h,:b,:floorId,:roomTypeId,:roomNo,:capacity,:u) RETURNING id, hostel_id',
      { h: f.hostel_id, b: f.building_id, floorId: d.floorId, roomTypeId: d.roomTypeId, roomNo, capacity, u: ctx.userId }), `Room ${roomNo} already exists`);
    if (d.createBeds !== false) await addBeds(ctx, r, capacity);
    created.push(roomNo);
  }
  await audit(ctx, 'bulk_create', 'room', null, null, { floorId: d.floorId, count, from: created[0], to: created[created.length - 1] });
  return { created: created.length, rooms: created };
}
async function updateRoom(ctx, perms, id, d) {
  const before = await roomRow(ctx, id); if (!before) throw notFound('Room not found'); needHostel(perms, 'room.edit', before.hostel_id);
  let { floor_id: floorId, room_type_id: typeId, building_id: buildingId } = before;
  if (d.floorId && d.floorId !== floorId) { // a room can move floors within its hostel only
    const f = await one(ctx, 'SELECT id, hostel_id, building_id FROM floors WHERE organization_id=:o AND id=:id AND deleted_at IS NULL', { id: d.floorId });
    if (!f || f.hostel_id !== before.hostel_id) throw notFound('Floor not found in this hostel'); floorId = f.id; buildingId = f.building_id;
  }
  if (d.roomTypeId && d.roomTypeId !== typeId) { if (!(await one(ctx, "SELECT id FROM room_types WHERE organization_id=:o AND id=:id AND deleted_at IS NULL AND status='active'", { id: d.roomTypeId }))) throw notFound('Room type not found'); typeId = d.roomTypeId; }
  const capacity = d.capacity ?? before.capacity;
  if (capacity < before.beds) throw unprocessable(`Room has ${before.beds} beds; remove beds before lowering the capacity`);
  if (d.status && d.status !== 'available' && before.occupied) throw unprocessable('Room has occupied beds');
  await unique(() => sequelize.query('UPDATE rooms SET floor_id=:floorId, building_id=:buildingId, room_type_id=:typeId, room_no=:roomNo, capacity=:capacity, status=:status, notes=:notes WHERE organization_id=:o AND id=:id',
    { replacements: { o: ctx.organizationId, id, floorId, buildingId, typeId, roomNo: d.roomNo ?? before.room_no, capacity, status: d.status ?? before.status, notes: d.notes ?? before.notes }, transaction: ctx.transaction }), 'A room with this number already exists in the hostel');
  await audit(ctx, 'update', 'room', id, before, d); return roomRow(ctx, id);
}
async function deleteRoom(ctx, perms, id) {
  const r = await roomRow(ctx, id); if (!r) throw notFound('Room not found'); needHostel(perms, 'room.delete', r.hostel_id);
  if (await countOf(ctx, "SELECT count(*)::int n FROM beds WHERE organization_id=:o AND room_id=:id AND deleted_at IS NULL AND status IN ('occupied','reserved')", { id })) throw unprocessable('Room has occupied or reserved beds');
  await sequelize.query('UPDATE beds SET deleted_at = now() WHERE organization_id=:o AND room_id=:id AND deleted_at IS NULL', { replacements: { o: ctx.organizationId, id }, transaction: ctx.transaction });
  await softDelete(ctx, 'rooms', id); await audit(ctx, 'delete', 'room', id); return { deleted: true };
}
async function setRoomFacilities(ctx, perms, id, facilityIds) {
  const r = await roomRow(ctx, id); if (!r) throw notFound('Room not found'); needHostel(perms, 'room.edit', r.hostel_id);
  const out = await setFacilities(ctx, 'room_facilities', 'room_id', id, facilityIds, 'room'); await audit(ctx, 'set_facilities', 'room', id, null, out); return out;
}

const BDC = 'x.id, x.hostel_id, h.name AS hostel_name, x.room_id, r.room_no, x.bed_no, x.status';
const bedFrom = 'beds x JOIN rooms r ON r.organization_id=x.organization_id AND r.id=x.room_id JOIN hostels h ON h.organization_id=x.organization_id AND h.id=x.hostel_id';
const bedRow = (ctx, id) => one(ctx, `SELECT ${BDC} FROM ${bedFrom} WHERE x.organization_id=:o AND x.id=:id AND x.deleted_at IS NULL`, { id });
async function listBeds(ctx, perms, q) {
  const ids = scopeOf(perms, 'bed.view'); const { limit, off, page: p } = page(q);
  const where = `x.organization_id=:o AND x.deleted_at IS NULL AND (:ids::uuid[] IS NULL OR x.hostel_id = ANY(:ids::uuid[])) AND (:hostel::uuid IS NULL OR x.hostel_id=:hostel) AND (:room::uuid IS NULL OR x.room_id=:room)
    AND (:status::text IS NULL OR x.status=:status)`;
  const r = { ids, hostel: q.hostelId || null, room: q.roomId || null, status: ['available', 'occupied', 'reserved', 'maintenance'].includes(q.status) ? q.status : null, limit, off };
  return { rows: await sel(ctx, `SELECT ${BDC} FROM ${bedFrom} WHERE ${where} ORDER BY h.name, r.room_no, length(x.bed_no), x.bed_no LIMIT :limit OFFSET :off`, r), meta: { page: p, limit, total: await countOf(ctx, `SELECT count(*)::int n FROM beds x WHERE ${where}`, r) } };
}
async function createBed(ctx, perms, d) {
  const room = await roomRow(ctx, d.roomId); if (!room) throw notFound('Room not found'); needHostel(perms, 'bed.add', room.hostel_id);
  if (room.beds >= room.capacity) throw unprocessable(`Room ${room.room_no} is full (${room.capacity} beds). Increase its capacity first.`);
  await plans.assertWithinLimit(ctx, 'max_beds', 1);
  const b = await unique(() => one(ctx, 'INSERT INTO beds (organization_id, hostel_id, room_id, bed_no, created_by) VALUES (:o,:h,:r,:no,:u) RETURNING id', { h: room.hostel_id, r: room.id, no: d.bedNo, u: ctx.userId }), 'This bed number already exists in the room');
  await audit(ctx, 'create', 'bed', b.id, null, d); return bedRow(ctx, b.id);
}
/** Infrastructure may only toggle available <-> maintenance; occupied/reserved belong to allocation. */
async function updateBed(ctx, perms, id, d) {
  const before = await bedRow(ctx, id); if (!before) throw notFound('Bed not found'); needHostel(perms, 'bed.edit', before.hostel_id);
  if (d.status && !['available', 'maintenance'].includes(before.status)) throw unprocessable(`Bed is ${before.status}; free it through allocation first`);
  await unique(() => sequelize.query('UPDATE beds SET bed_no=:no, status=:st WHERE organization_id=:o AND id=:id', { replacements: { o: ctx.organizationId, id, no: d.bedNo ?? before.bed_no, st: d.status ?? before.status }, transaction: ctx.transaction }), 'This bed number already exists in the room');
  await audit(ctx, 'update', 'bed', id, before, d); return bedRow(ctx, id);
}
async function deleteBed(ctx, perms, id) {
  const b = await bedRow(ctx, id); if (!b) throw notFound('Bed not found'); needHostel(perms, 'bed.delete', b.hostel_id);
  if (['occupied', 'reserved'].includes(b.status)) throw unprocessable(`Bed is ${b.status}`);
  await softDelete(ctx, 'beds', id); await audit(ctx, 'delete', 'bed', id); return { deleted: true };
}

// =============== overview ===============
async function overview(ctx, perms) {
  const ids = scopeOf(perms, 'hostel.view');
  return sel(ctx, `SELECT h.id, h.name, h.type, h.status,
      (SELECT count(*)::int FROM rooms r WHERE r.organization_id=h.organization_id AND r.hostel_id=h.id AND r.deleted_at IS NULL) AS rooms,
      count(x.id)::int AS beds, count(x.id) FILTER (WHERE x.status='available')::int AS available, count(x.id) FILTER (WHERE x.status='occupied')::int AS occupied,
      count(x.id) FILTER (WHERE x.status='reserved')::int AS reserved, count(x.id) FILTER (WHERE x.status='maintenance')::int AS maintenance
    FROM hostels h LEFT JOIN beds x ON x.organization_id=h.organization_id AND x.hostel_id=h.id AND x.deleted_at IS NULL
    WHERE h.organization_id=:o AND h.deleted_at IS NULL AND (:ids::uuid[] IS NULL OR h.id = ANY(:ids::uuid[])) GROUP BY h.id ORDER BY h.name`, { ids });
}
module.exports = { listFacilities, createFacility, updateFacility, deleteFacility, listRoomTypes, createRoomType, updateRoomType, deleteRoomType,
  listHostels, getHostel, createHostel, updateHostel, deleteHostel, setHostelFacilities, listBuildings, createBuilding, updateBuilding, deleteBuilding,
  listFloors, createFloor, updateFloor, deleteFloor, listRooms, getRoom, createRoom, bulkRooms, updateRoom, deleteRoom, setRoomFacilities,
  listBeds, createBed, updateBed, deleteBed, overview };
