const { z, uuid, ymd, id } = require('../attendance/attendance.zod');
const { moneyZero } = require('../finance/finance.zod');

const CATEGORIES = [
  'grocery',
  'cleaning',
  'stationery',
  'electrical',
  'plumbing',
  'linen',
  'kitchen',
  'other',
];
const qty = (min) =>
  z.coerce
    .number()
    .min(min)
    .max(1_000_000_000)
    .refine((n) => Math.abs(Math.round(n * 1000) - n * 1000) < 1e-6, 'At most 3 decimals')
    .transform((n) => n.toFixed(3));
const positive = qty(0.001);
const nonNeg = qty(0);
const code = z
  .string()
  .trim()
  .regex(/^[A-Za-z0-9][A-Za-z0-9._/-]{1,29}$/, 'Use 2-30 letters, digits or . _ / -');
const fields = {
  name: z.string().trim().min(2).max(120),
  category: z.enum(CATEGORIES),
  unit: z.string().trim().min(1).max(16),
  minStock: nonNeg,
  unitCost: moneyZero,
};
const reference = z.string().trim().max(80).nullable().optional();
const reason = z.string().trim().max(300).nullable().optional();

module.exports = {
  id,
  CATEGORIES,
  list: z.object({
    page: z.coerce.number().int().min(1).optional(),
    limit: z.coerce.number().int().min(1).max(100).optional(),
    q: z.string().trim().max(80).optional(),
    hostelId: uuid.optional(),
    category: z.enum(CATEGORIES).optional(),
    lowStock: z.enum(['1', 'true']).optional(),
    active: z.enum(['1', '0', 'true', 'false']).optional(),
  }),
  summary: z.object({ hostelId: uuid.optional() }),
  create: z.object({
    hostelId: uuid,
    code: code.optional(),
    name: fields.name,
    category: fields.category.default('other'),
    unit: fields.unit.default('pcs'),
    minStock: fields.minStock.default('0.000'),
    unitCost: fields.unitCost.default('0.00'),
    openingStock: nonNeg.optional(),
  }),
  update: z
    .object({
      name: fields.name,
      category: fields.category,
      unit: fields.unit,
      minStock: fields.minStock,
      unitCost: fields.unitCost,
      isActive: z.boolean(),
    })
    .partial()
    .strict()
    .refine((o) => Object.keys(o).length > 0, 'Nothing to update'),
  stock: z.discriminatedUnion('type', [
    z.object({
      type: z.literal('in'),
      quantity: positive,
      unitCost: moneyZero.optional(),
      reference,
      reason,
      movedOn: ymd.optional(),
    }),
    z.object({
      type: z.literal('out'),
      quantity: positive,
      reference,
      reason,
      movedOn: ymd.optional(),
    }),
    z.object({
      type: z.literal('adjust'),
      newStock: nonNeg,
      reference,
      reason: z.string().trim().min(3).max(300),
      movedOn: ymd.optional(),
    }),
  ]),
  movements: z.object({
    page: z.coerce.number().int().min(1).optional(),
    limit: z.coerce.number().int().min(1).max(100).optional(),
    itemId: uuid.optional(),
    hostelId: uuid.optional(),
    type: z.enum(['in', 'out', 'adjust', 'reversal']).optional(),
    from: ymd.optional(),
    to: ymd.optional(),
  }),
  reverse: z.object({ reason: z.string().trim().min(5).max(300) }),
};
