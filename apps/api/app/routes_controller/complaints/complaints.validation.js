const { z, uuid, id } = require('../attendance/attendance.zod');

const CATEGORIES = [
  'room',
  'mess',
  'cleanliness',
  'electrical',
  'plumbing',
  'security',
  'noise',
  'other',
];
const PRIORITIES = ['low', 'medium', 'high', 'urgent'];
const STATUSES = ['open', 'in_progress', 'resolved', 'closed', 'cancelled'];
const note = z.string().trim().min(3).max(1000);
const reason = z.string().trim().min(5).max(300);
const nonEmpty = (o) => Object.keys(o).length > 0;

const fields = {
  title: z.string().trim().min(3).max(160),
  description: z.string().trim().max(2000).nullable(),
  category: z.enum(CATEGORIES),
  priority: z.enum(PRIORITIES),
  roomId: uuid.nullable(),
  studentId: uuid.nullable(),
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
    assignedTo: uuid.optional(),
  }),
  summary: z.object({ hostelId: uuid.optional() }),
  create: z.object({
    hostelId: uuid,
    title: fields.title,
    description: fields.description.optional(),
    category: fields.category,
    priority: fields.priority.default('medium'),
    roomId: fields.roomId.optional(),
    studentId: fields.studentId.optional(),
  }),
  update: z
    .object({
      title: fields.title,
      description: fields.description,
      category: fields.category,
      priority: fields.priority,
      roomId: fields.roomId,
    })
    .partial()
    .refine(nonEmpty, 'Nothing to update'),
  assign: z.object({ staffId: uuid.nullable() }),
  status: z.object({
    status: z.enum(['in_progress', 'resolved', 'closed']),
    note: note.optional(),
  }),
  comment: z.object({ body: note, isInternal: z.boolean().default(false) }),
  cancel: z.object({ reason }),
};
