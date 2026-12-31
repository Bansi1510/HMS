const { z, uuid, ymd } = require('./attendance.zod');
module.exports = {
  roster: z.object({ hostelId: uuid, date: ymd.optional() }),
  mark: z
    .object({
      hostelId: uuid,
      date: ymd,
      entries: z
        .array(
          z
            .object({
              studentId: uuid,
              status: z.enum(['present', 'absent', 'late', 'leave']),
              note: z.string().trim().max(200).nullable().optional(),
            })
            .strict(),
        )
        .min(1)
        .max(500),
    })
    .strict(),
  summary: z.object({ hostelId: uuid, from: ymd, to: ymd }),
  records: z.object({ studentId: uuid, from: ymd.optional(), to: ymd.optional() }),
};
