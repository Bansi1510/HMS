const { z, uuid, ymd, id } = require('./attendance.zod');
const f = {
  leaveType: z.enum(['home', 'medical', 'emergency', 'other']),
  reason: z.string().trim().min(3).max(300),
  destination: z.string().trim().max(200).nullable(),
};
module.exports = {
  id,
  create: z
    .object({
      studentId: uuid,
      leaveType: f.leaveType,
      fromDate: ymd,
      toDate: ymd,
      reason: f.reason,
      destination: f.destination.optional(),
    })
    .strict(),
  update: z
    .object({
      leaveType: f.leaveType.optional(),
      fromDate: ymd.optional(),
      toDate: ymd.optional(),
      reason: f.reason.optional(),
      destination: f.destination.optional(),
    })
    .strict()
    .refine((o) => Object.keys(o).length > 0, 'Nothing to update'),
  decide: z.object({ note: z.string().trim().max(300).optional() }).strict(),
  reject: z.object({ note: z.string().trim().min(5).max(300) }).strict(),
  cancel: z.object({ note: z.string().trim().max(300).optional() }).strict(),
};
