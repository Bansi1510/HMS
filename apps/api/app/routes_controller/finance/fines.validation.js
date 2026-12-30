const { z, uuid, money, reason, id } = require('./finance.zod');
module.exports = {
  id,
  create: z.object({ studentId: uuid, amount: money, reason }).strict(),
  waive: z.object({ reason }).strict(),
};
