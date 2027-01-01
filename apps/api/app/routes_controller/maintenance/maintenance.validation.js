const { z, uuid, ymd, id } = require('../attendance/attendance.zod');
const { moneyZero } = require('../finance/finance.zod');

const CATEGORIES = [
  'electrical',
  'plumbing',
  'carpentry',
  'painting',
  'cleaning',
  'appliance',
  'other',
];
const PRIORITIES = ['low', 'medium', 'high', 'urgent'];
const STATUSES = ['requested', 'approved', 'in_progress', 'completed', 'rejected', 'cancelled'];
const reason = z.string().trim().min(5).max(300);
const nonEmpty = (o) => Object.keys(o).length > 0;

const fields = {
  title: z.string().trim().min(3).max(160),
  description: z.string().trim().max(2000).nullable(),
  category: z.enum(CATEGORIES),
  priority: z.enum(PRIORITIES),
  roomId: uuid.nullable(),
  estimatedCost: moneyZero,
  vendorName: z.string().trim().max(120).nullable(),
  scheduledOn: ymd.nullable(),
  assignedToStaffId: uuid.nullable(),
};

module.exports = {
  id,
  CATEGORIES,
  PRIORITIES,
  STATUSES,
  list: z.object({
    page: z.coerce.number().int().min(1).optional(),
    limit: z.coerce.number().int().min(1).max(100).optional(),
    q: z.string().trim().max(80).optional(),
    hostelId: uuid.optional(),
    status: z.enum(STATUSES).optional(),
    priority: z.enum(PRIORITIES).optional(),
    category: z.enum(CATEGORIES).optional(),
  }),
  summary: z.object({ hostelId: uuid.optional() }),
  create: z.object({
    hostelId: uuid,
    title: fields.title,
    description: fields.description.optional(),
    category: fields.category,
    priority: fields.priority.default('medium'),
    roomId: fields.roomId.optional(),
    complaintId: uuid.nullable().optional(),
    estimatedCost: fields.estimatedCost.default('0.00'),
    vendorName: fields.vendorName.optional(),
    scheduledOn: fields.scheduledOn.optional(),
    assignedToStaffId: fields.assignedToStaffId.optional(),
  }),
  update: z
    .object({
      title: fields.title,
      description: fields.description,
      category: fields.category,
      priority: fields.priority,
      roomId: fields.roomId,
      estimatedCost: fields.estimatedCost,
      vendorName: fields.vendorName,
      scheduledOn: fields.scheduledOn,
      assignedToStaffId: fields.assignedToStaffId,
    })
    .partial()
    .refine(nonEmpty, 'Nothing to update'),
  approve: z.object({ scheduledOn: ymd.optional(), assignedToStaffId: uuid.optional() }),
  reject: z.object({ reason }),
  cancel: z.object({ reason }),
  start: z.object({}).passthrough(),
  complete: z.object({
    actualCost: moneyZero,
    completedOn: ymd.optional(),
    vendorName: fields.vendorName.optional(),
  }),
};
