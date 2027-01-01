const { z } = require('zod');
// Normalize to E.164; bare 10-digit numbers are treated as Indian (+91).
const mobile = z
  .string()
  .trim()
  .transform((v) => v.replace(/[\s-]/g, ''))
  .transform((v) => (/^\d{10}$/.test(v) ? '+91' + v : v))
  .refine((v) => /^\+[1-9]\d{9,14}$/.test(v), 'Invalid mobile number');
const device = z
  .object({
    id: z.string().max(100).optional(),
    name: z.string().max(150).optional(),
    platform: z.enum(['web', 'android', 'ios']).optional(),
    pushToken: z.string().max(512).optional(),
  })
  .optional();
module.exports = {
  mobile,
  requestOtp: z.object({ mobile }),
  verifyOtp: z.object({ mobile, otp: z.string().regex(/^\d{6}$/, 'OTP must be 6 digits'), device }),
  passwordLogin: z.object({
    username: z.string().trim().min(3).max(40),
    password: z.string().min(1).max(128),
    device,
  }),
  changePassword: z
    .object({
      currentPassword: z.string().min(1).max(128),
      newPassword: z.string().min(1).max(128),
    })
    .strict(),
  refresh: z.object({ refreshToken: z.string().min(20).max(300) }),
  switchOrg: z.object({ organizationId: z.string().uuid() }),
  logout: z.object({}).optional(),
};
