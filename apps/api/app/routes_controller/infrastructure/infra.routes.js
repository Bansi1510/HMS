const express = require('express');
const { z } = require('zod');
const asyncHandler = require('../../../utils/lib/asyncHandler');
const validate = require('../../middlewares/validate');
const authenticate = require('../../middlewares/authenticate');
const tenantContext = require('../../middlewares/tenantContext');
const requirePermission = require('../../middlewares/requirePermission');
const { withTenant } = require('../../db/tenant');
const svc = require('./infra.service');

const uuid = z.string().uuid();
const idp = z.object({ id: uuid });
const txt = (n) => z.string().trim().min(1).max(n);
const opt = (n) => z.string().trim().max(n).optional().nullable();
const code = z
  .string()
  .trim()
  .regex(/^[A-Za-z0-9_-]{1,30}$/, 'Letters, digits, - and _ only');
const status = z.enum(['active', 'inactive']);
const money = z.coerce
  .number()
  .min(0)
  .max(10_000_000)
  .transform((n) => n.toFixed(2));
const cap = z.coerce.number().int().min(1).max(20);
const h = (fn, st = 200) =>
  asyncHandler(async (req, res) =>
    res
      .status(st)
      .json({ success: true, data: await withTenant(req.tenant, (ctx) => fn(req, ctx)) }),
  );
// anyScope: users holding the right only for some hostels still reach the route; the service enforces/filters per hostel.
const can = (k, anyScope = true) => requirePermission(k, { anyScope });
const part = (s) =>
  s
    .partial()
    .strict()
    .refine((o) => Object.keys(o).length > 0, 'Nothing to update');

const S = {
  facility: z
    .object({
      name: txt(100),
      scope: z.enum(['hostel', 'room', 'both']).optional(),
      icon: opt(40),
      description: opt(300),
    })
    .strict(),
  roomType: z
    .object({ name: txt(100), capacity: cap, baseRent: money.optional(), description: opt(300) })
    .strict(),
  hostel: z
    .object({
      branchId: uuid,
      code,
      name: txt(150),
      type: z.enum(['boys', 'girls', 'coed']),
      address: opt(500),
      phone: opt(20),
      email: z.string().email().max(255).optional().nullable(),
    })
    .strict(),
  building: z.object({ hostelId: uuid, code, name: txt(150) }).strict(),
  floor: z
    .object({ buildingId: uuid, floorNo: z.coerce.number().int().min(-5).max(100), name: txt(100) })
    .strict(),
  room: z
    .object({
      floorId: uuid,
      roomTypeId: uuid,
      roomNo: txt(30),
      capacity: cap.optional(),
      notes: opt(300),
      createBeds: z.boolean().optional(),
    })
    .strict(),
  bulk: z
    .object({
      floorId: uuid,
      roomTypeId: uuid,
      prefix: z.string().trim().max(10).optional(),
      from: z.coerce.number().int().min(0).max(99999),
      to: z.coerce.number().int().min(0).max(99999),
      pad: z.coerce.number().int().min(0).max(6).optional(),
      capacity: cap.optional(),
      createBeds: z.boolean().optional(),
    })
    .strict(),
  bed: z.object({ roomId: uuid, bedNo: txt(20) }).strict(),
  facilityIds: z.object({ facilityIds: z.array(uuid).max(100) }).strict(),
};
S.facilityPatch = part(S.facility.extend({ status }));
S.roomTypePatch = part(S.roomType.extend({ status }));
S.hostelPatch = part(S.hostel.extend({ status }));
S.buildingPatch = part(z.object({ code, name: txt(150), status }));
S.floorPatch = part(
  z.object({ floorNo: z.coerce.number().int().min(-5).max(100), name: txt(100), status }),
);
S.roomPatch = part(
  z.object({
    floorId: uuid,
    roomTypeId: uuid,
    roomNo: txt(30),
    capacity: cap,
    notes: opt(300),
    status: z.enum(['available', 'maintenance', 'inactive']),
  }),
);
S.bedPatch = part(z.object({ bedNo: txt(20), status: z.enum(['available', 'maintenance']) }));

const crud = (r, path, key, name, S2, fns) => {
  r.get(
    path,
    can(`${key}.view`),
    h((q, c) => fns.list(c, q.permissions, q.query)),
  );
  r.post(
    path,
    validate(S2.create),
    can(`${key}.add`, fns.addAnyScope),
    h((q, c) => fns.create(c, q.permissions, q.body), 201),
  );
  r.patch(
    `${path}/:id`,
    validate(idp, 'params'),
    validate(S2.patch),
    can(`${key}.edit`),
    h((q, c) => fns.update(c, q.permissions, q.params.id, q.body)),
  );
  r.delete(
    `${path}/:id`,
    validate(idp, 'params'),
    can(`${key}.delete`),
    h((q, c) => fns.remove(c, q.permissions, q.params.id)),
  );
};

const router = express.Router();
// Mounted at the API root; auth + tenant context apply ONLY to this module's own prefixes.
const PREFIXES = [
  '/hostels',
  '/buildings',
  '/floors',
  '/rooms',
  '/beds',
  '/room-types',
  '/facilities',
];
router.use(PREFIXES, authenticate, tenantContext);

// Org-level masters (not hostel-scoped)
crud(
  router,
  '/facilities',
  'facility',
  'facility',
  { create: S.facility, patch: S.facilityPatch },
  {
    addAnyScope: false,
    list: (c, _p, q) => svc.listFacilities(c, q),
    create: (c, _p, b) => svc.createFacility(c, b),
    update: (c, _p, id, b) => svc.updateFacility(c, id, b),
    remove: (c, _p, id) => svc.deleteFacility(c, id),
  },
);
crud(
  router,
  '/room-types',
  'room_type',
  'room type',
  { create: S.roomType, patch: S.roomTypePatch },
  {
    addAnyScope: false,
    list: (c, _p, q) => svc.listRoomTypes(c, q),
    create: (c, _p, b) => svc.createRoomType(c, b),
    update: (c, _p, id, b) => svc.updateRoomType(c, id, b),
    remove: (c, _p, id) => svc.deleteRoomType(c, id),
  },
);

// Hostels: creating one is organization-wide; everything below is checked per hostel
router.get(
  '/hostels/overview',
  can('hostel.view'),
  h((q, c) => svc.overview(c, q.permissions)),
);
crud(
  router,
  '/hostels',
  'hostel',
  'hostel',
  { create: S.hostel, patch: S.hostelPatch },
  {
    addAnyScope: false,
    list: svc.listHostels,
    create: (c, _p, b) => svc.createHostel(c, b),
    update: svc.updateHostel,
    remove: (c, _p, id) => svc.deleteHostel(c, id),
  },
);
router.get(
  '/hostels/:id',
  validate(idp, 'params'),
  can('hostel.view'),
  h((q, c) => svc.getHostel(c, q.permissions, q.params.id)),
);
router.put(
  '/hostels/:id/facilities',
  validate(idp, 'params'),
  validate(S.facilityIds),
  can('hostel.edit'),
  h((q, c) => svc.setHostelFacilities(c, q.permissions, q.params.id, q.body.facilityIds)),
);

crud(
  router,
  '/buildings',
  'building',
  'building',
  { create: S.building, patch: S.buildingPatch },
  {
    addAnyScope: true,
    list: svc.listBuildings,
    create: svc.createBuilding,
    update: svc.updateBuilding,
    remove: svc.deleteBuilding,
  },
);
crud(
  router,
  '/floors',
  'floor',
  'floor',
  { create: S.floor, patch: S.floorPatch },
  {
    addAnyScope: true,
    list: svc.listFloors,
    create: svc.createFloor,
    update: svc.updateFloor,
    remove: svc.deleteFloor,
  },
);
router.post(
  '/rooms/bulk',
  validate(S.bulk),
  can('room.add'),
  h((q, c) => svc.bulkRooms(c, q.permissions, q.body), 201),
);
crud(
  router,
  '/rooms',
  'room',
  'room',
  { create: S.room, patch: S.roomPatch },
  {
    addAnyScope: true,
    list: svc.listRooms,
    create: svc.createRoom,
    update: svc.updateRoom,
    remove: svc.deleteRoom,
  },
);
router.get(
  '/rooms/:id',
  validate(idp, 'params'),
  can('room.view'),
  h((q, c) => svc.getRoom(c, q.permissions, q.params.id)),
);
router.put(
  '/rooms/:id/facilities',
  validate(idp, 'params'),
  validate(S.facilityIds),
  can('room.edit'),
  h((q, c) => svc.setRoomFacilities(c, q.permissions, q.params.id, q.body.facilityIds)),
);
crud(
  router,
  '/beds',
  'bed',
  'bed',
  { create: S.bed, patch: S.bedPatch },
  {
    addAnyScope: true,
    list: svc.listBeds,
    create: svc.createBed,
    update: svc.updateBed,
    remove: svc.deleteBed,
  },
);
module.exports = router;
