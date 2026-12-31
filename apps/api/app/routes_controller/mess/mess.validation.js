const { z, uuid, ymd, id } = require('../attendance/attendance.zod');
const money = z.coerce
  .number()
  .min(0)
  .max(1_000_000)
  .refine((n) => Math.abs(Math.round(n * 100) - n * 100) < 1e-6, 'At most 2 decimals')
  .transform((n) => n.toFixed(2));
const meal = z.enum(['breakfast', 'lunch', 'snacks', 'dinner']);
const plan = {
  name: z.string().trim().min(2).max(80),
  description: z.string().trim().max(200).nullable(),
  hasBreakfast: z.boolean(),
  hasLunch: z.boolean(),
  hasSnacks: z.boolean(),
  hasDinner: z.boolean(),
  monthlyPrice: money,
  isActive: z.boolean(),
};
const hostelQ = z.object({ hostelId: uuid }).passthrough();
module.exports = {
  id,
  hostelQ,
  createPlan: z
    .object({
      hostelId: uuid,
      name: plan.name,
      description: plan.description.optional(),
      hasBreakfast: plan.hasBreakfast.optional(),
      hasLunch: plan.hasLunch.optional(),
      hasSnacks: plan.hasSnacks.optional(),
      hasDinner: plan.hasDinner.optional(),
      monthlyPrice: plan.monthlyPrice,
    })
    .strict(),
  updatePlan: z
    .object({
      name: plan.name.optional(),
      description: plan.description.optional(),
      hasBreakfast: plan.hasBreakfast.optional(),
      hasLunch: plan.hasLunch.optional(),
      hasSnacks: plan.hasSnacks.optional(),
      hasDinner: plan.hasDinner.optional(),
      monthlyPrice: plan.monthlyPrice.optional(),
      isActive: plan.isActive.optional(),
    })
    .strict()
    .refine((o) => Object.keys(o).length > 0, 'Nothing to update'),
  saveMenu: z
    .object({
      hostelId: uuid,
      entries: z
        .array(
          z
            .object({
              dayOfWeek: z.number().int().min(0).max(6),
              meal,
              items: z.string().trim().max(300),
            })
            .strict(),
        )
        .min(1)
        .max(28),
    })
    .strict(),
  createSub: z.object({ studentId: uuid, planId: uuid, fromDate: ymd.optional() }).strict(),
  updateSub: z
    .object({
      planId: uuid.optional(),
      status: z.enum(['active', 'paused', 'ended']).optional(),
      toDate: ymd.optional(),
    })
    .strict()
    .refine((o) => Object.keys(o).length > 0, 'Nothing to update'),
  roster: z.object({ hostelId: uuid, date: ymd.optional(), meal }).passthrough(),
  mark: z
    .object({
      hostelId: uuid,
      date: ymd,
      meal,
      entries: z
        .array(z.object({ studentId: uuid, taken: z.boolean() }).strict())
        .min(1)
        .max(500),
    })
    .strict(),
  summary: z.object({ hostelId: uuid, from: ymd, to: ymd }).passthrough(),
};
