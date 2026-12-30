// Hostel infrastructure (Phase 8). Sequelize models only. Every query is tenant-scoped twice: RLS (organization_id = app_org_id())
// and an explicit organizationId in each `where`. Rows are soft-deleted (paranoid models), never removed.
const plans = require('../billing/plan.service');
const { notFound, unprocessable, forbidden, conflict } = require('../../../utils/lib/errors');
const { page, like, unique, audit, scopeOf, needHostel } = require('../../helpers/tenantSql');
const { clean, inScope, Op, destroyRow, countBy } = require('../../helpers/query');
const {
  sequelize,
  Facility,
  RoomType,
  Hostel,
  Branch,
  Building,
  Floor,
  Room,
  Bed,
  HostelFacility,
  RoomFacility,
} = require('../../db/models');

const t = (ctx) => ({ transaction: ctx.transaction });
const org = (ctx, w = {}) => ({ organizationId: ctx.organizationId, ...w });
const ilike = (l, ...cols) => ({ [Op.or]: cols.map((c) => ({ [c]: { [Op.iLike]: l } })) });
/** Combines an optional filter value with the caller's hostel scope. */
const hostelWhere = (ids, hostelId) =>
  ids
    ? hostelId
      ? { [Op.and]: [{ [Op.eq]: hostelId }, inScope(ids)] }
      : inScope(ids)
    : hostelId || undefined;

plans.registerUsage('max_hostels', (ctx) => Hostel.count({ where: org(ctx), ...t(ctx) }));
plans.registerUsage('max_beds', (ctx) => Bed.count({ where: org(ctx), ...t(ctx) }));

async function hostelOf(ctx, id) {
  const h = await Hostel.findOne({
    where: org(ctx, { id }),
    attributes: ['id', 'branchId', 'name', 'status'],
    ...t(ctx),
  });
  if (!h) throw notFound('Hostel not found');
  return h;
}

// =============== facilities ===============
const facDto = (f) => ({
  id: f.id,
  name: f.name,
  scope: f.scope,
  icon: f.icon,
  description: f.description,
  status: f.status,
  created_at: f.created_at,
});
const listFacilities = async (ctx, q) => {
  const { limit, off, page: p } = page(q);
  const l = like(q.q);
  const and = [];
  if (l) and.push({ name: { [Op.iLike]: l } });
  if (['hostel', 'room'].includes(q.scope)) and.push({ scope: { [Op.in]: [q.scope, 'both'] } });
  const { rows, count } = await Facility.findAndCountAll({
    where: org(ctx, and.length ? { [Op.and]: and } : {}),
    order: [['name', 'ASC']],
    limit,
    offset: off,
    ...t(ctx),
  });
  return { rows: rows.map(facDto), meta: { page: p, limit, total: count } };
};
async function createFacility(ctx, d) {
  const f = await unique(
    () =>
      Facility.create(
        {
          organizationId: ctx.organizationId,
          name: d.name,
          scope: d.scope || 'both',
          icon: d.icon || null,
          description: d.description || null,
          createdBy: ctx.userId,
        },
        t(ctx),
      ),
    'A facility with this name already exists',
  );
  await audit(ctx, 'create', 'facility', f.id, null, d);
  return facDto(await f.reload(t(ctx)));
}
async function updateFacility(ctx, id, d) {
  const f = await Facility.findOne({ where: org(ctx, { id }), ...t(ctx) });
  if (!f) throw notFound('Facility not found');
  const before = facDto(f);
  f.set(
    clean({
      name: d.name,
      scope: d.scope,
      icon: d.icon,
      description: d.description,
      status: d.status,
    }),
  );
  await unique(() => f.save(t(ctx)), 'A facility with this name already exists');
  await audit(ctx, 'update', 'facility', id, before, d);
  return facDto(f);
}
async function deleteFacility(ctx, id) {
  await destroyRow(ctx, Facility, id, 'Not found');
  await audit(ctx, 'delete', 'facility', id);
  return { deleted: true };
}

// =============== room types ===============
const rtDto = (r, rooms) => ({
  id: r.id,
  name: r.name,
  capacity: r.capacity,
  base_rent: r.baseRent,
  description: r.description,
  status: r.status,
  created_at: r.created_at,
  ...(rooms ? { rooms: rooms[r.id] || 0 } : {}),
});
const listRoomTypes = async (ctx, q) => {
  const { limit, off, page: p } = page(q);
  const l = like(q.q);
  const { rows, count } = await RoomType.findAndCountAll({
    where: org(ctx, l ? { name: { [Op.iLike]: l } } : {}),
    order: [
      ['capacity', 'ASC'],
      ['name', 'ASC'],
    ],
    limit,
    offset: off,
    ...t(ctx),
  });
  const counts = await countBy(
    Room,
    org(ctx, { roomTypeId: rows.map((r) => r.id) }),
    'room_type_id',
    ctx,
  );
  return { rows: rows.map((r) => rtDto(r, counts)), meta: { page: p, limit, total: count } };
};
async function createRoomType(ctx, d) {
  const r = await unique(
    () =>
      RoomType.create(
        {
          organizationId: ctx.organizationId,
          name: d.name,
          capacity: d.capacity,
          baseRent: d.baseRent ?? '0.00',
          description: d.description || null,
          createdBy: ctx.userId,
        },
        t(ctx),
      ),
    'A room type with this name already exists',
  );
  await audit(ctx, 'create', 'room_type', r.id, null, d);
  return rtDto(await r.reload(t(ctx)));
}
async function updateRoomType(ctx, id, d) {
  const r = await RoomType.findOne({ where: org(ctx, { id }), ...t(ctx) });
  if (!r) throw notFound('Room type not found');
  const before = rtDto(r);
  r.set(
    clean({
      name: d.name,
      capacity: d.capacity,
      baseRent: d.baseRent,
      description: d.description,
      status: d.status,
    }),
  );
  await unique(() => r.save(t(ctx)), 'A room type with this name already exists');
  await audit(ctx, 'update', 'room_type', id, before, d);
  return rtDto(r); // existing rooms keep their own capacity
}
async function deleteRoomType(ctx, id) {
  if (await Room.count({ where: org(ctx, { roomTypeId: id }), ...t(ctx) }))
    throw unprocessable('Rooms still use this room type');
  await destroyRow(ctx, RoomType, id, 'Not found');
  await audit(ctx, 'delete', 'room_type', id);
  return { deleted: true };
}

// =============== hostels ===============
const hostelDto = (h) => ({
  id: h.id,
  branch_id: h.branchId,
  branch_name: h.branch?.name,
  code: h.code,
  name: h.name,
  type: h.type,
  address: h.address,
  phone: h.phone,
  email: h.email,
  status: h.status,
  created_at: h.created_at,
});
const HOSTEL_INCLUDE = [{ model: Branch, as: 'branch', attributes: ['name'], paranoid: false }];
const hostelRow = (ctx, id) =>
  Hostel.findOne({ where: org(ctx, { id }), include: HOSTEL_INCLUDE, ...t(ctx) });
async function listHostels(ctx, perms, q) {
  const ids = scopeOf(perms, 'hostel.view');
  const { limit, off, page: p } = page(q);
  const l = like(q.q);
  const where = org(
    ctx,
    clean({
      id: ids ? inScope(ids) : undefined,
      branchId: q.branchId,
      status: ['active', 'inactive'].includes(q.status) ? q.status : undefined,
    }),
  );
  if (l) where[Op.or] = [{ name: { [Op.iLike]: l } }, { code: { [Op.iLike]: l } }];
  const { rows, count } = await Hostel.findAndCountAll({
    where,
    include: HOSTEL_INCLUDE,
    order: [['name', 'ASC']],
    limit,
    offset: off,
    ...t(ctx),
  });
  const hid = rows.map((h) => h.id);
  const rooms = await countBy(Room, org(ctx, { hostelId: hid }), 'hostel_id', ctx);
  const beds = await countBy(Bed, org(ctx, { hostelId: hid }), 'hostel_id', ctx);
  const occ = await countBy(Bed, org(ctx, { hostelId: hid, status: 'occupied' }), 'hostel_id', ctx);
  return {
    rows: rows.map((h) => ({
      ...hostelDto(h),
      rooms: rooms[h.id] || 0,
      beds: beds[h.id] || 0,
      occupied_beds: occ[h.id] || 0,
    })),
    meta: { page: p, limit, total: count },
  };
}
async function getHostel(ctx, perms, id) {
  needHostel(perms, 'hostel.view', id);
  const h = await hostelRow(ctx, id);
  if (!h) throw notFound('Hostel not found');
  const out = hostelDto(h);
  const links = await HostelFacility.findAll({
    where: org(ctx, { hostelId: id }),
    attributes: ['facilityId'],
    ...t(ctx),
  });
  const facs = links.length
    ? await Facility.findAll({
        where: org(ctx, { id: links.map((x) => x.facilityId) }),
        attributes: ['id', 'name', 'icon'],
        order: [['name', 'ASC']],
        ...t(ctx),
      })
    : [];
  out.facilities = facs.map((f) => ({ id: f.id, name: f.name, icon: f.icon }));
  const bc = await countBy(Bed, org(ctx, { hostelId: id }), 'status', ctx);
  out.beds = {
    total: Object.values(bc).reduce((a, b) => a + b, 0),
    available: bc.available || 0,
    occupied: bc.occupied || 0,
    reserved: bc.reserved || 0,
    maintenance: bc.maintenance || 0,
  };
  return out;
}
const activeBranch = (ctx, id) =>
  Branch.findOne({ where: org(ctx, { id, status: 'active' }), attributes: ['id'], ...t(ctx) });
async function createHostel(ctx, d) {
  if (!(await activeBranch(ctx, d.branchId))) throw notFound('Branch not found');
  await plans.assertWithinLimit(ctx, 'max_hostels', 1);
  const h = await unique(
    () =>
      Hostel.create(
        {
          organizationId: ctx.organizationId,
          branchId: d.branchId,
          code: d.code,
          name: d.name,
          type: d.type,
          address: d.address || null,
          phone: d.phone || null,
          email: d.email || null,
          createdBy: ctx.userId,
        },
        t(ctx),
      ),
    'A hostel with this code already exists',
  );
  await audit(ctx, 'create', 'hostel', h.id, null, d);
  return hostelDto(await hostelRow(ctx, h.id));
}
async function updateHostel(ctx, perms, id, d) {
  needHostel(perms, 'hostel.edit', id);
  const h = await Hostel.findOne({ where: org(ctx, { id }), ...t(ctx) });
  if (!h) throw notFound('Hostel not found');
  const before = h.toJSON();
  if (d.branchId && d.branchId !== h.branchId) {
    // moving between branches needs org-wide rights
    if (!perms.orgWide.has('hostel.edit') && !perms.isOwner)
      throw forbidden('Only organization-wide editors can move a hostel between branches');
    if (!(await activeBranch(ctx, d.branchId))) throw notFound('Branch not found');
  }
  if (
    d.type &&
    d.type !== h.type &&
    (await Bed.count({
      where: org(ctx, { hostelId: id, status: ['occupied', 'reserved'] }),
      ...t(ctx),
    }))
  )
    throw unprocessable('Cannot change the hostel type while beds are occupied or reserved');
  h.set(
    clean({
      branchId: d.branchId,
      code: d.code,
      name: d.name,
      type: d.type,
      address: d.address,
      phone: d.phone,
      email: d.email,
      status: d.status,
    }),
  );
  await unique(() => h.save(t(ctx)), 'A hostel with this code already exists');
  await audit(ctx, 'update', 'hostel', id, before, d);
  return getHostel(ctx, perms, id);
}
async function deleteHostel(ctx, id) {
  if (await Building.count({ where: org(ctx, { hostelId: id }), ...t(ctx) }))
    throw unprocessable("Remove the hostel's buildings first");
  await destroyRow(ctx, Hostel, id, 'Not found');
  await audit(ctx, 'delete', 'hostel', id);
  return { deleted: true };
}
/** Replaces a hostel's / room's facility links (mapping rows only). */
async function setFacilities(ctx, Link, col, ownerId, facilityIds, scope) {
  const ids = [...new Set(facilityIds)];
  const ok = ids.length
    ? await Facility.count({ where: org(ctx, { id: ids, scope: [scope, 'both'] }), ...t(ctx) })
    : 0;
  if (ok !== ids.length)
    throw unprocessable('One or more facilities are invalid for this resource');
  await Link.destroy({ where: org(ctx, { [col]: ownerId }), ...t(ctx) });
  if (ids.length)
    await Link.bulkCreate(
      ids.map((f) => ({ organizationId: ctx.organizationId, [col]: ownerId, facilityId: f })),
      t(ctx),
    );
  return { facilityIds: ids };
}
async function setHostelFacilities(ctx, perms, id, facilityIds) {
  needHostel(perms, 'hostel.edit', id);
  await hostelOf(ctx, id);
  const r = await setFacilities(ctx, HostelFacility, 'hostelId', id, facilityIds, 'hostel');
  await audit(ctx, 'set_facilities', 'hostel', id, null, r);
  return r;
}

// =============== buildings ===============
const bldDto = (b) => ({
  id: b.id,
  hostel_id: b.hostelId,
  hostel_name: b.hostel?.name,
  code: b.code,
  name: b.name,
  status: b.status,
  created_at: b.created_at,
});
const BLD_INCLUDE = [{ model: Hostel, as: 'hostel', attributes: ['name'], paranoid: false }];
async function listBuildings(ctx, perms, q) {
  const ids = scopeOf(perms, 'building.view');
  const { limit, off, page: p } = page(q);
  const l = like(q.q);
  const where = org(ctx, clean({ hostelId: hostelWhere(ids, q.hostelId) }));
  if (l) where[Op.or] = [{ name: { [Op.iLike]: l } }, { code: { [Op.iLike]: l } }];
  const { rows, count } = await Building.findAndCountAll({
    where,
    include: BLD_INCLUDE,
    order: [
      [{ model: Hostel, as: 'hostel' }, 'name', 'ASC'],
      ['name', 'ASC'],
    ],
    limit,
    offset: off,
    ...t(ctx),
  });
  return { rows: rows.map(bldDto), meta: { page: p, limit, total: count } };
}
const buildingRow = (ctx, id) =>
  Building.findOne({ where: org(ctx, { id }), include: BLD_INCLUDE, ...t(ctx) });
async function createBuilding(ctx, perms, d) {
  needHostel(perms, 'building.add', d.hostelId);
  await hostelOf(ctx, d.hostelId);
  const b = await unique(
    () =>
      Building.create(
        {
          organizationId: ctx.organizationId,
          hostelId: d.hostelId,
          code: d.code,
          name: d.name,
          createdBy: ctx.userId,
        },
        t(ctx),
      ),
    'A building with this code already exists in the hostel',
  );
  await audit(ctx, 'create', 'building', b.id, null, d);
  return bldDto(await buildingRow(ctx, b.id));
}
async function updateBuilding(ctx, perms, id, d) {
  const b = await buildingRow(ctx, id);
  if (!b) throw notFound('Building not found');
  needHostel(perms, 'building.edit', b.hostelId);
  const before = bldDto(b);
  b.set(clean({ code: d.code, name: d.name, status: d.status }));
  await unique(() => b.save(t(ctx)), 'A building with this code already exists in the hostel');
  await audit(ctx, 'update', 'building', id, before, d);
  return bldDto(b);
}
async function deleteBuilding(ctx, perms, id) {
  const b = await buildingRow(ctx, id);
  if (!b) throw notFound('Building not found');
  needHostel(perms, 'building.delete', b.hostelId);
  if (await Floor.count({ where: org(ctx, { buildingId: id }), ...t(ctx) }))
    throw unprocessable("Remove the building's floors first");
  await destroyRow(ctx, Building, id, 'Not found');
  await audit(ctx, 'delete', 'building', id);
  return { deleted: true };
}

// =============== floors ===============
const floorDto = (f) => ({
  id: f.id,
  hostel_id: f.hostelId,
  hostel_name: f.hostel?.name,
  building_id: f.buildingId,
  building_name: f.building?.name,
  floor_no: f.floorNo,
  name: f.name,
  status: f.status,
});
const FLOOR_INCLUDE = [
  { model: Hostel, as: 'hostel', attributes: ['name'], paranoid: false },
  { model: Building, as: 'building', attributes: ['name'], paranoid: false },
];
async function listFloors(ctx, perms, q) {
  const ids = scopeOf(perms, 'floor.view');
  const { limit, off, page: p } = page(q);
  const where = org(
    ctx,
    clean({ hostelId: hostelWhere(ids, q.hostelId), buildingId: q.buildingId }),
  );
  const { rows, count } = await Floor.findAndCountAll({
    where,
    include: FLOOR_INCLUDE,
    order: [
      [{ model: Hostel, as: 'hostel' }, 'name', 'ASC'],
      [{ model: Building, as: 'building' }, 'name', 'ASC'],
      ['floorNo', 'ASC'],
    ],
    limit,
    offset: off,
    ...t(ctx),
  });
  return { rows: rows.map(floorDto), meta: { page: p, limit, total: count } };
}
const floorRow = (ctx, id) =>
  Floor.findOne({ where: org(ctx, { id }), include: FLOOR_INCLUDE, ...t(ctx) });
async function createFloor(ctx, perms, d) {
  const b = await Building.findOne({
    where: org(ctx, { id: d.buildingId }),
    attributes: ['id', 'hostelId'],
    ...t(ctx),
  });
  if (!b) throw notFound('Building not found');
  needHostel(perms, 'floor.add', b.hostelId);
  const f = await unique(
    () =>
      Floor.create(
        {
          organizationId: ctx.organizationId,
          hostelId: b.hostelId,
          buildingId: d.buildingId,
          floorNo: d.floorNo,
          name: d.name,
          createdBy: ctx.userId,
        },
        t(ctx),
      ),
    'This floor number already exists in the building',
  );
  await audit(ctx, 'create', 'floor', f.id, null, d);
  return floorDto(await floorRow(ctx, f.id));
}
async function updateFloor(ctx, perms, id, d) {
  const f = await floorRow(ctx, id);
  if (!f) throw notFound('Floor not found');
  needHostel(perms, 'floor.edit', f.hostelId);
  const before = floorDto(f);
  f.set(clean({ floorNo: d.floorNo, name: d.name, status: d.status }));
  await unique(() => f.save(t(ctx)), 'This floor number already exists in the building');
  await audit(ctx, 'update', 'floor', id, before, d);
  return floorDto(f);
}
async function deleteFloor(ctx, perms, id) {
  const f = await floorRow(ctx, id);
  if (!f) throw notFound('Floor not found');
  needHostel(perms, 'floor.delete', f.hostelId);
  if (await Room.count({ where: org(ctx, { floorId: id }), ...t(ctx) }))
    throw unprocessable("Remove the floor's rooms first");
  await destroyRow(ctx, Floor, id, 'Not found');
  await audit(ctx, 'delete', 'floor', id);
  return { deleted: true };
}

// =============== rooms & beds ===============
const ROOM_INCLUDE = [
  { model: Hostel, as: 'hostel', attributes: ['name'], paranoid: false },
  { model: Building, as: 'building', attributes: ['name'], paranoid: false },
  { model: Floor, as: 'floor', attributes: ['name', 'floorNo'], paranoid: false },
  { model: RoomType, as: 'roomType', attributes: ['name'], paranoid: false },
];
const roomDto = (r, beds = {}, occ = {}) => ({
  id: r.id,
  hostel_id: r.hostelId,
  hostel_name: r.hostel?.name,
  building_id: r.buildingId,
  building_name: r.building?.name,
  floor_id: r.floorId,
  floor_name: r.floor?.name,
  floor_no: r.floor?.floorNo,
  room_type_id: r.roomTypeId,
  room_type: r.roomType?.name,
  room_no: r.roomNo,
  capacity: r.capacity,
  status: r.status,
  notes: r.notes,
  beds: beds[r.id] || 0,
  occupied: occ[r.id] || 0,
});
async function withCounts(ctx, rooms) {
  const rid = rooms.map((r) => r.id);
  const beds = await countBy(Bed, org(ctx, { roomId: rid }), 'room_id', ctx);
  const occ = await countBy(Bed, org(ctx, { roomId: rid, status: 'occupied' }), 'room_id', ctx);
  return rooms.map((r) => roomDto(r, beds, occ));
}
const roomRow = async (ctx, id) => {
  const r = await Room.findOne({ where: org(ctx, { id }), include: ROOM_INCLUDE, ...t(ctx) });
  return r && (await withCounts(ctx, [r]))[0];
};
async function listRooms(ctx, perms, q) {
  const ids = scopeOf(perms, 'room.view');
  const { limit, off, page: p } = page(q);
  const l = like(q.q);
  const where = org(
    ctx,
    clean({
      hostelId: hostelWhere(ids, q.hostelId),
      buildingId: q.buildingId,
      floorId: q.floorId,
      roomTypeId: q.roomTypeId,
      status: ['available', 'maintenance', 'inactive'].includes(q.status) ? q.status : undefined,
    }),
  );
  if (l) where.roomNo = { [Op.iLike]: l };
  const { rows, count } = await Room.findAndCountAll({
    where,
    include: ROOM_INCLUDE,
    limit,
    offset: off,
    ...t(ctx),
    order: [
      [{ model: Hostel, as: 'hostel' }, 'name', 'ASC'],
      [{ model: Building, as: 'building' }, 'name', 'ASC'],
      [{ model: Floor, as: 'floor' }, 'floorNo', 'ASC'],
      ['roomNo', 'ASC'],
    ],
  });
  return { rows: await withCounts(ctx, rows), meta: { page: p, limit, total: count } };
}
async function getRoom(ctx, perms, id) {
  const r = await roomRow(ctx, id);
  if (!r) throw notFound('Room not found');
  needHostel(perms, 'room.view', r.hostel_id);
  const links = await RoomFacility.findAll({
    where: org(ctx, { roomId: id }),
    attributes: ['facilityId'],
    ...t(ctx),
  });
  const facs = links.length
    ? await Facility.findAll({
        where: org(ctx, { id: links.map((x) => x.facilityId) }),
        attributes: ['id', 'name', 'icon'],
        order: [['name', 'ASC']],
        ...t(ctx),
      })
    : [];
  r.facilities = facs.map((f) => ({ id: f.id, name: f.name, icon: f.icon }));
  const beds = await Bed.findAll({
    where: org(ctx, { roomId: id }),
    attributes: ['id', 'bedNo', 'status'],
    ...t(ctx),
  });
  r.bedList = beds
    .sort((a, b) => a.bedNo.length - b.bedNo.length || a.bedNo.localeCompare(b.bedNo))
    .map((b) => ({ id: b.id, bed_no: b.bedNo, status: b.status }));
  return r;
}
/** Floor + type validated against each other: the floor fixes hostel & building; the type is a tenant master. */
async function placement(ctx, perms, floorId, roomTypeId, key) {
  const f = await Floor.findOne({
    where: org(ctx, { id: floorId }),
    attributes: ['id', 'hostelId', 'buildingId'],
    ...t(ctx),
  });
  if (!f) throw notFound('Floor not found');
  needHostel(perms, key, f.hostelId);
  const ty = await RoomType.findOne({
    where: org(ctx, { id: roomTypeId, status: 'active' }),
    attributes: ['id', 'capacity'],
    ...t(ctx),
  });
  if (!ty) throw notFound('Room type not found');
  return { f, t: ty };
}
async function addBeds(ctx, room, n, startAt = 1) {
  if (!n) return 0;
  await plans.assertWithinLimit(ctx, 'max_beds', n);
  await Bed.bulkCreate(
    Array.from({ length: n }, (_, i) => ({
      organizationId: ctx.organizationId,
      hostelId: room.hostelId,
      roomId: room.id,
      bedNo: String(startAt + i),
      createdBy: ctx.userId,
    })),
    t(ctx),
  );
  return n;
}
async function createRoom(ctx, perms, d) {
  const { f, t: ty } = await placement(ctx, perms, d.floorId, d.roomTypeId, 'room.add');
  const capacity = d.capacity ?? ty.capacity;
  const r = await unique(
    () =>
      Room.create(
        {
          organizationId: ctx.organizationId,
          hostelId: f.hostelId,
          buildingId: f.buildingId,
          floorId: d.floorId,
          roomTypeId: d.roomTypeId,
          roomNo: d.roomNo,
          capacity,
          notes: d.notes || null,
          createdBy: ctx.userId,
        },
        t(ctx),
      ),
    'A room with this number already exists in the hostel',
  );
  if (d.createBeds !== false) await addBeds(ctx, r, capacity);
  await audit(ctx, 'create', 'room', r.id, null, { ...d, capacity });
  return roomRow(ctx, r.id);
}
/** Create many rooms at once: prefix + numbers from..to (max 100) on one floor. All-or-nothing. */
async function bulkRooms(ctx, perms, d) {
  const { f, t: ty } = await placement(ctx, perms, d.floorId, d.roomTypeId, 'room.add');
  const count = d.to - d.from + 1;
  const capacity = d.capacity ?? ty.capacity;
  if (count < 1 || count > 100) throw unprocessable('A bulk run can create 1 to 100 rooms');
  await plans.assertWithinLimit(ctx, 'max_beds', d.createBeds === false ? 0 : count * capacity);
  const nos = Array.from(
    { length: count },
    (_, i) => `${d.prefix || ''}${String(d.from + i).padStart(d.pad || 0, '0')}`,
  );
  const dup = await Room.findOne({
    where: org(ctx, { hostelId: f.hostelId, roomNo: nos }),
    attributes: ['roomNo'],
    ...t(ctx),
  });
  if (dup) throw conflict(`Room ${dup.roomNo} already exists`);
  const rooms = await unique(
    () =>
      Room.bulkCreate(
        nos.map((roomNo) => ({
          organizationId: ctx.organizationId,
          hostelId: f.hostelId,
          buildingId: f.buildingId,
          floorId: d.floorId,
          roomTypeId: d.roomTypeId,
          roomNo,
          capacity,
          createdBy: ctx.userId,
        })),
        { ...t(ctx), returning: true },
      ),
    'A room in this range already exists',
  );
  if (d.createBeds !== false) {
    await Bed.bulkCreate(
      rooms.flatMap((r) =>
        Array.from({ length: capacity }, (_, i) => ({
          organizationId: ctx.organizationId,
          hostelId: r.hostelId,
          roomId: r.id,
          bedNo: String(1 + i),
          createdBy: ctx.userId,
        })),
      ),
      t(ctx),
    );
  }
  const created = nos;
  await audit(ctx, 'bulk_create', 'room', null, null, {
    floorId: d.floorId,
    count,
    from: created[0],
    to: created[created.length - 1],
  });
  return { created: created.length, rooms: created };
}
async function updateRoom(ctx, perms, id, d) {
  const before = await roomRow(ctx, id);
  if (!before) throw notFound('Room not found');
  needHostel(perms, 'room.edit', before.hostel_id);
  const room = await Room.findOne({ where: org(ctx, { id }), ...t(ctx) });
  let { floorId, roomTypeId, buildingId } = room;
  if (d.floorId && d.floorId !== floorId) {
    // a room can move floors within its hostel only
    const f = await Floor.findOne({
      where: org(ctx, { id: d.floorId }),
      attributes: ['id', 'hostelId', 'buildingId'],
      ...t(ctx),
    });
    if (!f || f.hostelId !== before.hostel_id) throw notFound('Floor not found in this hostel');
    floorId = f.id;
    buildingId = f.buildingId;
  }
  if (d.roomTypeId && d.roomTypeId !== roomTypeId) {
    if (
      !(await RoomType.count({
        where: org(ctx, { id: d.roomTypeId, status: 'active' }),
        ...t(ctx),
      }))
    )
      throw notFound('Room type not found');
    roomTypeId = d.roomTypeId;
  }
  const capacity = d.capacity ?? before.capacity;
  if (capacity < before.beds)
    throw unprocessable(`Room has ${before.beds} beds; remove beds before lowering the capacity`);
  if (d.status && d.status !== 'available' && before.occupied)
    throw unprocessable('Room has occupied beds');
  room.set({
    floorId,
    buildingId,
    roomTypeId,
    capacity,
    ...clean({ roomNo: d.roomNo, status: d.status, notes: d.notes }),
  });
  await unique(() => room.save(t(ctx)), 'A room with this number already exists in the hostel');
  await audit(ctx, 'update', 'room', id, before, d);
  return roomRow(ctx, id);
}
async function deleteRoom(ctx, perms, id) {
  const r = await roomRow(ctx, id);
  if (!r) throw notFound('Room not found');
  needHostel(perms, 'room.delete', r.hostel_id);
  if (
    await Bed.count({
      where: org(ctx, { roomId: id, status: ['occupied', 'reserved'] }),
      ...t(ctx),
    })
  )
    throw unprocessable('Room has occupied or reserved beds');
  await Bed.destroy({ where: org(ctx, { roomId: id }), ...t(ctx) });
  await destroyRow(ctx, Room, id, 'Not found');
  await audit(ctx, 'delete', 'room', id);
  return { deleted: true };
}
async function setRoomFacilities(ctx, perms, id, facilityIds) {
  const r = await roomRow(ctx, id);
  if (!r) throw notFound('Room not found');
  needHostel(perms, 'room.edit', r.hostel_id);
  const out = await setFacilities(ctx, RoomFacility, 'roomId', id, facilityIds, 'room');
  await audit(ctx, 'set_facilities', 'room', id, null, out);
  return out;
}

const BED_INCLUDE = [
  { model: Room, as: 'room', attributes: ['roomNo'], paranoid: false },
  { model: Hostel, as: 'hostel', attributes: ['name'], paranoid: false },
];
const bedDto = (x) => ({
  id: x.id,
  hostel_id: x.hostelId,
  hostel_name: x.hostel?.name,
  room_id: x.roomId,
  room_no: x.room?.roomNo,
  bed_no: x.bedNo,
  status: x.status,
});
const bedRow = (ctx, id) =>
  Bed.findOne({ where: org(ctx, { id }), include: BED_INCLUDE, ...t(ctx) });
async function listBeds(ctx, perms, q) {
  const ids = scopeOf(perms, 'bed.view');
  const { limit, off, page: p } = page(q);
  const where = org(
    ctx,
    clean({
      hostelId: hostelWhere(ids, q.hostelId),
      roomId: q.roomId,
      status: ['available', 'occupied', 'reserved', 'maintenance'].includes(q.status)
        ? q.status
        : undefined,
    }),
  );
  const { rows, count } = await Bed.findAndCountAll({
    where,
    include: BED_INCLUDE,
    limit,
    offset: off,
    ...t(ctx),
    order: [
      [{ model: Hostel, as: 'hostel' }, 'name', 'ASC'],
      [{ model: Room, as: 'room' }, 'roomNo', 'ASC'],
      [sequelize.fn('length', sequelize.col('Bed.bed_no')), 'ASC'],
      ['bedNo', 'ASC'],
    ],
  });
  return { rows: rows.map(bedDto), meta: { page: p, limit, total: count } };
}
async function createBed(ctx, perms, d) {
  const room = await roomRow(ctx, d.roomId);
  if (!room) throw notFound('Room not found');
  needHostel(perms, 'bed.add', room.hostel_id);
  if (room.beds >= room.capacity)
    throw unprocessable(
      `Room ${room.room_no} is full (${room.capacity} beds). Increase its capacity first.`,
    );
  await plans.assertWithinLimit(ctx, 'max_beds', 1);
  const b = await unique(
    () =>
      Bed.create(
        {
          organizationId: ctx.organizationId,
          hostelId: room.hostel_id,
          roomId: room.id,
          bedNo: d.bedNo,
          createdBy: ctx.userId,
        },
        t(ctx),
      ),
    'This bed number already exists in the room',
  );
  await audit(ctx, 'create', 'bed', b.id, null, d);
  return bedDto(await bedRow(ctx, b.id));
}
/** Infrastructure may only toggle available <-> maintenance; occupied/reserved belong to allocation. */
async function updateBed(ctx, perms, id, d) {
  const b = await bedRow(ctx, id);
  if (!b) throw notFound('Bed not found');
  needHostel(perms, 'bed.edit', b.hostelId);
  const before = bedDto(b);
  if (d.status && !['available', 'maintenance'].includes(b.status))
    throw unprocessable(`Bed is ${b.status}; free it through allocation first`);
  b.set(clean({ bedNo: d.bedNo, status: d.status }));
  await unique(() => b.save(t(ctx)), 'This bed number already exists in the room');
  await audit(ctx, 'update', 'bed', id, before, d);
  return bedDto(b);
}
async function deleteBed(ctx, perms, id) {
  const b = await bedRow(ctx, id);
  if (!b) throw notFound('Bed not found');
  needHostel(perms, 'bed.delete', b.hostelId);
  if (['occupied', 'reserved'].includes(b.status)) throw unprocessable(`Bed is ${b.status}`);
  await destroyRow(ctx, Bed, id, 'Not found');
  await audit(ctx, 'delete', 'bed', id);
  return { deleted: true };
}

// =============== overview ===============
async function overview(ctx, perms) {
  const ids = scopeOf(perms, 'hostel.view');
  const hostels = await Hostel.findAll({
    where: org(ctx, ids ? { id: inScope(ids) } : {}),
    attributes: ['id', 'name', 'type', 'status'],
    order: [['name', 'ASC']],
    ...t(ctx),
  });
  const hid = hostels.map((h) => h.id);
  const rooms = await countBy(Room, org(ctx, { hostelId: hid }), 'hostel_id', ctx);
  const beds = await Bed.findAll({
    where: org(ctx, { hostelId: hid }),
    attributes: ['hostelId', 'status', [sequelize.fn('count', sequelize.col('id')), 'n']],
    group: ['hostel_id', 'status'],
    raw: true,
    ...t(ctx),
  });
  const by = {};
  for (const r of beds) {
    (by[r.hostelId] ||= {})[r.status] = Number(r.n);
  }
  return hostels.map((h) => {
    const b = by[h.id] || {};
    return {
      id: h.id,
      name: h.name,
      type: h.type,
      status: h.status,
      rooms: rooms[h.id] || 0,
      beds: Object.values(b).reduce((a, c) => a + c, 0),
      available: b.available || 0,
      occupied: b.occupied || 0,
      reserved: b.reserved || 0,
      maintenance: b.maintenance || 0,
    };
  });
}
module.exports = {
  listFacilities,
  createFacility,
  updateFacility,
  deleteFacility,
  listRoomTypes,
  createRoomType,
  updateRoomType,
  deleteRoomType,
  listHostels,
  getHostel,
  createHostel,
  updateHostel,
  deleteHostel,
  setHostelFacilities,
  listBuildings,
  createBuilding,
  updateBuilding,
  deleteBuilding,
  listFloors,
  createFloor,
  updateFloor,
  deleteFloor,
  listRooms,
  getRoom,
  createRoom,
  bulkRooms,
  updateRoom,
  deleteRoom,
  setRoomFacilities,
  listBeds,
  createBed,
  updateBed,
  deleteBed,
  overview,
};
