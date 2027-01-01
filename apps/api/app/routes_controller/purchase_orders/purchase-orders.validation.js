const { z, uuid, ymd, id } = require('../attendance/attendance.zod');
const { moneyZero } = require('../finance/finance.zod');

const STATUSES = ['draft', 'approved', 'received', 'cancelled'];
const qty = z.coerce
  .number()
  .min(0.001)
  .max(1_000_000)
  .refine((n) => Math.abs(Math.round(n * 1000) - n * 1000) < 1e-6, 'At most 3 decimals')
  .transform((n) => n.toFixed(3));
const line = z.object({ itemId: uuid, quantity: qty, unitCost: moneyZero });
const lines = z.array(line).min(1, 'Add at least one line').max(50);
const notes = z.string().trim().max(1000).nullable();
module.exports = {
  id,
  STATUSES,
  list: z.object({
    page: z.coerce.number().int().min(1).optional(),
    limit: z.coerce.number().int().min(1).max(100).optional(),
    q: z.string().trim().max(80).optional(),
    hostelId: uuid.optional(),
    vendorId: uuid.optional(),
    status: z.enum(STATUSES).optional(),
  }),
  summary: z.object({ hostelId: uuid.optional() }),
  create: z.object({
    hostelId: uuid,
    vendorId: uuid,
    orderDate: ymd.optional(),
    expectedOn: ymd.nullable().optional(),
    notes: notes.optional(),
    lines,
  }),
  update: z
    .object({
      vendorId: uuid,
      orderDate: ymd,
      expectedOn: ymd.nullable(),
      notes,
      lines,
    })
    .partial()
    .strict()
    .refine((o) => Object.keys(o).length > 0, 'Nothing to update'),
  receive: z.object({ receivedOn: ymd.optional() }),
  cancel: z.object({ reason: z.string().trim().min(5).max(300) }),
};
