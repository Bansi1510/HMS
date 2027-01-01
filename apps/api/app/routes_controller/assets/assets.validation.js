const { z, uuid, ymd, id } = require('../attendance/attendance.zod');
const { moneyZero } = require('../finance/finance.zod');

const CATEGORIES = [
  'furniture',
  'electrical',
  'appliance',
  'kitchen',
  'bedding',
  'it',
  'safety',
  'other',
];
const STATUSES = ['in_use', 'in_store', 'under_repair', 'disposed'];
const fields = {
  name: z.string().trim().min(2).max(120),
  category: z.enum(CATEGORIES),
  assetTag: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9][A-Za-z0-9._/-]{1,29}$/, 'Use 2-30 letters, digits or . _ / -'),
  serialNo: z.string().trim().max(80).nullable(),
  roomId: uuid.nullable(),
  assignedStaffId: uuid.nullable(),
  vendorId: uuid.nullable(),
  purchaseDate: ymd.nullable(),
  purchaseCost: moneyZero,
  warrantyUntil: ymd.nullable(),
  notes: z.string().trim().max(1000).nullable(),
};
// the asset tag is permanent once issued
const { assetTag: _tag, ...updatable } = fields;
module.exports = {
  id,
  CATEGORIES,
  STATUSES,
  list: z.object({
    page: z.coerce.number().int().min(1).optional(),
    limit: z.coerce.number().int().min(1).max(100).optional(),
    q: z.string().trim().max(80).optional(),
    hostelId: uuid.optional(),
    roomId: uuid.optional(),
    status: z.enum(STATUSES).optional(),
    category: z.enum(CATEGORIES).optional(),
    warranty: z.enum(['expiring', 'expired']).optional(),
  }),
  summary: z.object({ hostelId: uuid.optional() }),
  create: z.object({
    hostelId: uuid,
    name: fields.name,
    category: fields.category.default('other'),
    assetTag: fields.assetTag.optional(),
    serialNo: fields.serialNo.optional(),
    roomId: fields.roomId.optional(),
    assignedStaffId: fields.assignedStaffId.optional(),
    vendorId: fields.vendorId.optional(),
    status: z.enum(['in_use', 'in_store', 'under_repair']).default('in_use'),
    purchaseDate: fields.purchaseDate.optional(),
    purchaseCost: fields.purchaseCost.default('0.00'),
    warrantyUntil: fields.warrantyUntil.optional(),
    notes: fields.notes.optional(),
  }),
  update: z
    .object(updatable)
    .partial()
    .strict()
    .refine((o) => Object.keys(o).length > 0, 'Nothing to update'),
  status: z.object({
    status: z.enum(STATUSES),
    note: z.string().trim().min(3).max(300).optional(),
    roomId: uuid.nullable().optional(),
  }),
};
