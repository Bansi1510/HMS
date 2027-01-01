const { z, id } = require('../attendance/attendance.zod');

const fields = {
  name: z.string().trim().min(2).max(120),
  contactPerson: z.string().trim().max(120).nullable(),
  mobile: z
    .string()
    .trim()
    .regex(/^\+?[0-9 -]{7,18}$/, 'Enter a valid phone number')
    .nullable(),
  email: z.string().trim().email().max(160).nullable(),
  address: z.string().trim().max(500).nullable(),
  gstin: z.string().trim().max(20).nullable(),
  isActive: z.boolean(),
};
module.exports = {
  id,
  list: z.object({
    page: z.coerce.number().int().min(1).optional(),
    limit: z.coerce.number().int().min(1).max(100).optional(),
    q: z.string().trim().max(80).optional(),
    active: z.enum(['1', '0', 'true', 'false']).optional(),
  }),
  create: z.object({
    name: fields.name,
    contactPerson: fields.contactPerson.optional(),
    mobile: fields.mobile.optional(),
    email: fields.email.optional(),
    address: fields.address.optional(),
    gstin: fields.gstin.optional(),
  }),
  update: z
    .object(fields)
    .partial()
    .strict()
    .refine((o) => Object.keys(o).length > 0, 'Nothing to update'),
};
