const { z, uuid, ymd, money, id } = require('./finance.zod');
const f = {
  hostelId: uuid.nullable(),
  category: z.string().trim().min(2).max(60),
  title: z.string().trim().min(2).max(150),
  vendor: z.string().trim().max(150).nullable(),
  amount: money,
  expenseDate: ymd,
};
module.exports = {
  id,
  create: z
    .object({
      hostelId: f.hostelId.optional(),
      category: f.category,
      title: f.title,
      vendor: f.vendor.optional(),
      amount: f.amount,
      expenseDate: f.expenseDate,
    })
    .strict(),
  update: z
    .object({
      hostelId: f.hostelId.optional(),
      category: f.category.optional(),
      title: f.title.optional(),
      vendor: f.vendor.optional(),
      amount: f.amount.optional(),
      expenseDate: f.expenseDate.optional(),
    })
    .strict()
    .refine((o) => Object.keys(o).length > 0, 'Nothing to update'),
  decide: z.object({ note: z.string().trim().max(300).optional() }).strict(),
  reject: z.object({ note: z.string().trim().min(5).max(300) }).strict(),
};
