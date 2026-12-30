// Request schemas for the allocation & deposit endpoints (zod). Strict: unknown keys are rejected, so organization_id can never be injected.
const { z } = require('zod');

const uuid = z.string().uuid();
const id = z.object({ id: uuid });
const ymd = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD')
  .refine((v) => !Number.isNaN(Date.parse(v)), 'Invalid date');
const money = z.coerce
  .number()
  .positive()
  .max(10_000_000)
  .refine((n) => Math.abs(Math.round(n * 100) - n * 100) < 1e-6, 'At most 2 decimals')
  .transform((n) => n.toFixed(2));
const rent = z.coerce
  .number()
  .min(0)
  .max(10_000_000)
  .transform((n) => n.toFixed(2));
const reason = z.string().trim().min(5).max(300);
const mode = z.enum(['cash', 'upi', 'bank', 'cheque', 'card']);
const optText = (max) => z.string().trim().max(max).optional();

module.exports = {
  id,
  allocate: z
    .object({
      studentId: uuid,
      bedId: uuid,
      startDate: ymd.optional(),
      rent: rent.optional(),
      note: optText(300),
    })
    .strict(),
  update: z
    .object({ rent: rent.optional(), note: z.string().trim().max(300).nullable().optional() })
    .strict()
    .refine((o) => Object.keys(o).length > 0, 'Nothing to update'),
  cancel: z.object({ reason }).strict(),
  vacate: z.object({ reason, checkOutDate: ymd.optional() }).strict(),
  transfer: z.object({ bedId: uuid, reason }).strict(),
  collect: z
    .object({ studentId: uuid, amount: money, mode, reference: optText(100), note: optText(300) })
    .strict(),
  refund: z.object({ amount: money, mode, reference: optText(100), note: optText(300) }).strict(),
  forfeit: z.object({ amount: money, reason }).strict(),
};
