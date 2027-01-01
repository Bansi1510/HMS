const { z, ymd } = require('../attendance/attendance.zod');

module.exports = {
  list: z
    .object({
      page: z.coerce.number().int().min(1).optional(),
      limit: z.coerce.number().int().min(1).max(100).optional(),
      q: z.string().trim().max(80).optional(),
      entity: z.string().trim().max(80).optional(),
      action: z.string().trim().max(100).optional(),
      from: ymd.optional(),
      to: ymd.optional(),
    })
    .passthrough(),
};
