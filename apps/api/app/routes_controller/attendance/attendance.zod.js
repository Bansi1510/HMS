// Shared zod primitives for attendance & leave.
const { z } = require('zod');
const uuid = z.string().uuid();
const ymd = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD')
  .refine((v) => !Number.isNaN(Date.parse(v)), 'Invalid date');
const id = z.object({ id: uuid });
module.exports = { z, uuid, ymd, id };
