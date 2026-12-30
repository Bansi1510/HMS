const { z, uuid, money, reason, mode, id } = require('./finance.zod');
module.exports = {
  id,
  collect: z
    .object({
      studentId: uuid,
      amount: money,
      mode,
      invoiceId: uuid.optional(),
      reference: z.string().trim().max(100).optional(),
      note: z.string().trim().max(300).optional(),
    })
    .strict(),
  refund: z
    .object({
      amount: money,
      reason,
      mode: mode.optional(),
      reference: z.string().trim().max(100).optional(),
    })
    .strict(),
};
