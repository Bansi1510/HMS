const { z, id } = require('../attendance/attendance.zod');
const { ENTITIES } = require('../../helpers/dependents');

module.exports = {
  params: z.object({ entity: z.enum(Object.keys(ENTITIES)), id: id.shape.id }),
};
