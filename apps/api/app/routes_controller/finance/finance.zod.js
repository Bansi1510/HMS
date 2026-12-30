// Shared zod primitives for the finance validations.
const { z } = require('zod');
const uuid = z.string().uuid();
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
const moneyZero = z.coerce
  .number()
  .min(0)
  .max(10_000_000)
  .refine((n) => Math.abs(Math.round(n * 100) - n * 100) < 1e-6, 'At most 2 decimals')
  .transform((n) => n.toFixed(2));
const reason = z.string().trim().min(5).max(300);
const mode = z.enum(['cash', 'upi', 'bank', 'cheque', 'card']);
const id = z.object({ id: uuid });
module.exports = { z, uuid, ymd, money, moneyZero, reason, mode, id };
