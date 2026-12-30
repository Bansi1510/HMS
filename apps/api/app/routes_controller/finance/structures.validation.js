const { z, uuid, moneyZero, id } = require('./finance.zod');
const f = {
  categoryId: uuid,
  hostelId: uuid.nullable(),
  roomTypeId: uuid.nullable(),
  amount: moneyZero,
  frequency: z.enum(['monthly', 'one_time']),
  status: z.enum(['active', 'inactive']),
};
module.exports = {
  id,
  create: z
    .object({
      categoryId: f.categoryId,
      hostelId: f.hostelId.optional(),
      roomTypeId: f.roomTypeId.optional(),
      amount: f.amount,
      frequency: f.frequency.default('monthly'),
      status: f.status.default('active'),
    })
    .strict(),
  update: z
    .object({
      categoryId: f.categoryId.optional(),
      hostelId: f.hostelId.optional(),
      roomTypeId: f.roomTypeId.optional(),
      amount: f.amount.optional(),
      frequency: f.frequency.optional(),
      status: f.status.optional(),
    })
    .strict()
    .refine((o) => Object.keys(o).length > 0, 'Nothing to update'),
};
