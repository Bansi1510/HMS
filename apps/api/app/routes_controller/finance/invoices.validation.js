const { z, uuid, ymd, money, reason, id } = require('./finance.zod');
const line = z
  .object({
    categoryId: uuid.optional(),
    description: z.string().trim().min(2).max(200),
    amount: money,
  })
  .strict();
module.exports = {
  id,
  create: z
    .object({
      studentId: uuid,
      dueDate: ymd,
      lines: z.array(line).min(1).max(30),
      includeOpenFines: z.boolean().default(false),
    })
    .strict(),
  generate: z
    .object({
      hostelId: uuid,
      period: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Use YYYY-MM'),
      dueDate: ymd,
    })
    .strict(),
  cancel: z.object({ reason }).strict(),
};
