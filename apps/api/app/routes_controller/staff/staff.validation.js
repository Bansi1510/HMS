const { z, uuid, ymd, id } = require('../attendance/attendance.zod');
const { moneyZero, mode } = require('../finance/finance.zod');

const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use HH:MM (24 hour)');
const period = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Use YYYY-MM');
const reason = z.string().trim().min(5).max(300);
const DESIGNATIONS = [
  'warden',
  'cook',
  'security',
  'cleaner',
  'accountant',
  'maintenance',
  'other',
];
const mobile = z
  .string()
  .trim()
  .regex(/^\+?\d{10,15}$/, 'Enter a valid mobile number');
const staff = {
  fullName: z.string().trim().min(2).max(120),
  designation: z.enum(DESIGNATIONS),
  mobile: mobile.nullable(),
  email: z.string().trim().email().max(160).nullable(),
  joiningDate: ymd,
  baseSalary: moneyZero,
  notes: z.string().trim().max(500).nullable(),
  shiftId: uuid.nullable(),
  userId: uuid.nullable(),
  status: z.enum(['active', 'inactive', 'left']),
};
const nonEmpty = (o) => Object.keys(o).length > 0;
const shift = { name: z.string().trim().min(2).max(60), start: hhmm, end: hhmm };

module.exports = {
  id,
  DESIGNATIONS,
  createStaff: z
    .object({
      hostelId: uuid,
      employeeCode: z.string().trim().min(2).max(30).optional(),
      fullName: staff.fullName,
      designation: staff.designation,
      mobile: staff.mobile.optional(),
      email: staff.email.optional(),
      joiningDate: staff.joiningDate,
      baseSalary: staff.baseSalary,
      notes: staff.notes.optional(),
      shiftId: staff.shiftId.optional(),
      userId: staff.userId.optional(),
    })
    .strict(),
  updateStaff: z
    .object({
      fullName: staff.fullName.optional(),
      designation: staff.designation.optional(),
      mobile: staff.mobile.optional(),
      email: staff.email.optional(),
      joiningDate: staff.joiningDate.optional(),
      baseSalary: staff.baseSalary.optional(),
      notes: staff.notes.optional(),
      shiftId: staff.shiftId.optional(),
      userId: staff.userId.optional(),
      status: staff.status.optional(),
    })
    .strict()
    .refine(nonEmpty, 'Nothing to update'),
  createShift: z
    .object({ hostelId: uuid, name: shift.name, startTime: shift.start, endTime: shift.end })
    .strict(),
  updateShift: z
    .object({
      name: shift.name.optional(),
      startTime: shift.start.optional(),
      endTime: shift.end.optional(),
      isActive: z.boolean().optional(),
    })
    .strict()
    .refine(nonEmpty, 'Nothing to update'),
  roster: z.object({ hostelId: uuid, date: ymd.optional() }).passthrough(),
  mark: z
    .object({
      hostelId: uuid,
      date: ymd,
      entries: z
        .array(
          z
            .object({
              staffId: uuid,
              status: z.enum(['present', 'absent', 'half_day', 'leave']),
              checkIn: hhmm.nullable().optional(),
              checkOut: hhmm.nullable().optional(),
              remarks: z.string().trim().max(200).nullable().optional(),
            })
            .strict(),
        )
        .min(1)
        .max(300),
    })
    .strict(),
  summary: z.object({ hostelId: uuid, month: period }).passthrough(),
  generate: z.object({ hostelId: uuid, period }).strict(),
  updateSlip: z
    .object({ allowances: moneyZero.optional(), deductions: moneyZero.optional() })
    .strict()
    .refine(nonEmpty, 'Nothing to update'),
  pay: z.object({ mode, reference: z.string().trim().max(80).optional() }).strict(),
  reasonBody: z.object({ reason }).strict(),
};
