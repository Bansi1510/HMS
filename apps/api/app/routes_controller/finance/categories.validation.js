const { z, id } = require('./finance.zod');
const base = {
  name: z.string().trim().min(2).max(100),
  kind: z.enum(['recurring', 'one_time']),
  status: z.enum(['active', 'inactive']),
};
module.exports = {
  id,
  create: z
    .object({
      ...base,
      kind: base.kind.default('recurring'),
      status: base.status.default('active'),
    })
    .strict(),
  update: z
    .object({
      name: base.name.optional(),
      kind: base.kind.optional(),
      status: base.status.optional(),
    })
    .strict()
    .refine((o) => Object.keys(o).length > 0, 'Nothing to update'),
};
