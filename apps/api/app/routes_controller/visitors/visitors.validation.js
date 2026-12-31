const { z, uuid, ymd, id } = require('../attendance/attendance.zod');
const f = {
  visitorName: z.string().trim().min(2).max(120),
  phone: z
    .string()
    .trim()
    .regex(/^[0-9+\-\s]{7,20}$/, 'Enter a valid phone number')
    .nullable(),
  relation: z.string().trim().max(40).nullable(),
  purpose: z.string().trim().max(200).nullable(),
  idProofType: z.enum(['aadhaar', 'passport', 'driving_licence', 'voter_id', 'other']).nullable(),
  idProofNo: z.string().trim().max(40).nullable(),
  expectedAt: z.string().datetime({ offset: true }).nullable(),
};
module.exports = {
  id,
  ymd,
  uuid,
  create: z
    .object({
      studentId: uuid,
      visitorName: f.visitorName,
      phone: f.phone.optional(),
      relation: f.relation.optional(),
      purpose: f.purpose.optional(),
      idProofType: f.idProofType.optional(),
      idProofNo: f.idProofNo.optional(),
      expectedAt: f.expectedAt.optional(),
    })
    .strict(),
  decide: z.object({ note: z.string().trim().max(300).optional() }).strict(),
  reject: z.object({ note: z.string().trim().min(5).max(300) }).strict(),
  list: z
    .object({
      hostelId: uuid.optional(),
      status: z.enum(['pending', 'approved', 'rejected', 'checked_in', 'checked_out']).optional(),
      date: ymd.optional(),
    })
    .passthrough(),
};
