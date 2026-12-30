const express = require('express');
const { z } = require('zod');
const asyncHandler = require('../../../utils/lib/asyncHandler');
const validate = require('../../middlewares/validate');
const authenticate = require('../../middlewares/authenticate');
const tenantContext = require('../../middlewares/tenantContext');
const requirePermission = require('../../middlewares/requirePermission');
const { withTenant } = require('../../db/tenant');
const { mobile } = require('../auth/auth.schemas');
const svc = require('./students.service');

const uuid = z.string().uuid();
const idp = z.object({ id: uuid });
const txt = (n) => z.string().trim().min(1).max(n);
const opt = (n) =>
  z
    .string()
    .trim()
    .max(n)
    .optional()
    .nullable()
    .transform((v) => (v === '' ? null : v));
const ymd = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD')
  .refine((v) => !Number.isNaN(Date.parse(v)), 'Invalid date');
const dob = ymd.refine(
  (v) => v <= new Date().toISOString().slice(0, 10) && v >= '1940-01-01',
  'Date of birth is not plausible',
);
const gender = z.enum(['male', 'female', 'other']);
const email = z
  .string()
  .trim()
  .email()
  .max(255)
  .optional()
  .nullable()
  .transform((v) => (v === '' ? null : v));
const h = (fn, st = 200) =>
  asyncHandler(async (req, res) =>
    res
      .status(st)
      .json({ success: true, data: await withTenant(req.tenant, (ctx) => fn(req, ctx)) }),
  );
// anyScope: a right held for some hostels still reaches the route; the service enforces it per hostel / per record.
const can = (k) => requirePermission(k, { anyScope: true });
const part = (s) =>
  s
    .partial()
    .strict()
    .refine((o) => Object.keys(o).length > 0, 'Nothing to update');

const guardianBody = z
  .object({ fullName: txt(150), mobile, email, occupation: opt(100), address: opt(500) })
  .strict();
const link = z
  .object({
    guardianId: uuid.optional(),
    guardian: guardianBody.optional(),
    relation: txt(30),
    isPrimary: z.boolean().optional(),
    isEmergency: z.boolean().optional(),
  })
  .strict()
  .refine((v) => !!v.guardianId !== !!v.guardian, 'Provide either guardianId or guardian');
const personal = {
  fullName: txt(150),
  gender,
  dob,
  mobile: mobile.optional().nullable(),
  email,
  bloodGroup: z.enum(['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-']).optional().nullable(),
  address: opt(500),
  city: opt(100),
  state: opt(100),
  pincode: opt(10),
  institution: opt(200),
  course: opt(150),
  yearOfStudy: z.coerce.number().int().min(1).max(12).optional().nullable(),
};
const upload = z
  .object({
    publicId: z.string().min(10).max(300),
    version: z.coerce.number().int().positive(),
    signature: z.string().length(40),
    resourceType: z.enum(['image', 'raw']),
    bytes: z.coerce.number().int().min(1),
    format: z.string().min(2).max(10),
    originalFilename: z.string().max(255).optional(),
  })
  .strict();
const S = {
  student: z
    .object({
      ...personal,
      hostelId: uuid.optional().nullable(),
      joinedOn: ymd.optional(),
      guardians: z.array(link).max(5).optional(),
    })
    .strict(),
  studentPatch: part(
    z.object({ ...personal, hostelId: uuid.nullable(), photoFileId: uuid.nullable() }),
  ),
  status: z
    .object({
      status: z.enum(['active', 'inactive', 'blocked', 'alumni']),
      reason: z.string().trim().min(5).max(300),
    })
    .strict(),
  guardian: guardianBody,
  guardianPatch: part(guardianBody),
  link,
  linkPatch: part(
    z.object({ relation: txt(30), isPrimary: z.boolean(), isEmergency: z.boolean() }),
  ),
  admission: z
    .object({
      fullName: txt(150),
      gender,
      dob,
      mobile: mobile.optional().nullable(),
      email,
      institution: opt(200),
      course: opt(150),
      yearOfStudy: z.coerce.number().int().min(1).max(12).optional().nullable(),
      guardianName: opt(150),
      guardianMobile: mobile.optional().nullable(),
      guardianRelation: opt(30),
      hostelId: uuid.optional().nullable(),
      roomTypeId: uuid.optional().nullable(),
      expectedJoinDate: ymd.optional().nullable(),
      notes: opt(500),
    })
    .strict(),
  note: z.object({ note: z.string().trim().max(300).optional() }).strict(),
  reason: z.object({ reason: z.string().trim().min(5).max(300) }).strict(),
  admit: z.object({ hostelId: uuid.nullable().optional(), joinedOn: ymd.optional() }).strict(),
  docSig: z.object({ studentId: uuid }).strict(),
  doc: z
    .object({
      studentId: uuid,
      docType: z.enum([
        'photo',
        'id_proof',
        'address_proof',
        'admission_letter',
        'college_id',
        'medical',
        'other',
      ]),
      upload,
    })
    .strict(),
};
S.admissionPatch = part(S.admission);

const router = express.Router();
router.use(
  ['/students', '/guardians', '/admissions', '/student-documents'],
  authenticate,
  tenantContext,
);

router.get(
  '/students',
  can('student.view'),
  h((q, c) => svc.listStudents(c, q.permissions, q.query)),
);
router.post(
  '/students',
  validate(S.student),
  can('student.add'),
  h((q, c) => svc.createStudent(c, q.permissions, q.body), 201),
);
router.get(
  '/students/:id',
  validate(idp, 'params'),
  can('student.view'),
  h((q, c) => svc.getStudent(c, q.permissions, q.params.id)),
);
router.patch(
  '/students/:id',
  validate(idp, 'params'),
  validate(S.studentPatch),
  can('student.edit'),
  h((q, c) => svc.updateStudent(c, q.permissions, q.params.id, q.body)),
);
router.post(
  '/students/:id/status',
  validate(idp, 'params'),
  validate(S.status),
  can('student.edit'),
  h((q, c) => svc.setStatus(c, q.permissions, q.params.id, q.body)),
);
router.delete(
  '/students/:id',
  validate(idp, 'params'),
  can('student.delete'),
  h((q, c) => svc.deleteStudent(c, q.permissions, q.params.id)),
);
router.get(
  '/students/:id/guardians',
  validate(idp, 'params'),
  can('guardian.view'),
  h((q, c) => svc.studentGuardians(c, q.permissions, q.params.id)),
);
router.post(
  '/students/:id/guardians',
  validate(idp, 'params'),
  validate(S.link),
  can('guardian.add'),
  h((q, c) => svc.linkGuardian(c, q.permissions, q.params.id, q.body), 201),
);
const lp = z.object({ id: uuid, linkId: uuid });
router.patch(
  '/students/:id/guardians/:linkId',
  validate(lp, 'params'),
  validate(S.linkPatch),
  can('guardian.edit'),
  h((q, c) => svc.updateLink(c, q.permissions, q.params.id, q.params.linkId, q.body)),
);
router.delete(
  '/students/:id/guardians/:linkId',
  validate(lp, 'params'),
  can('guardian.delete'),
  h((q, c) => svc.unlinkGuardian(c, q.permissions, q.params.id, q.params.linkId)),
);

router.get(
  '/guardians',
  can('guardian.view'),
  h((q, c) => svc.listGuardians(c, q.permissions, q.query)),
);
router.post(
  '/guardians',
  validate(S.guardian),
  can('guardian.add'),
  h((q, c) => svc.createGuardian(c, q.permissions, q.body), 201),
);
router.get(
  '/guardians/:id',
  validate(idp, 'params'),
  can('guardian.view'),
  h((q, c) => svc.getGuardian(c, q.permissions, q.params.id)),
);
router.patch(
  '/guardians/:id',
  validate(idp, 'params'),
  validate(S.guardianPatch),
  can('guardian.edit'),
  h((q, c) => svc.updateGuardian(c, q.permissions, q.params.id, q.body)),
);
router.delete(
  '/guardians/:id',
  validate(idp, 'params'),
  can('guardian.delete'),
  h((q, c) => svc.deleteGuardian(c, q.permissions, q.params.id)),
);

router.get(
  '/admissions',
  can('student_admission.view'),
  h((q, c) => svc.listAdmissions(c, q.permissions, q.query)),
);
router.post(
  '/admissions',
  validate(S.admission),
  can('student_admission.add'),
  h((q, c) => svc.createAdmission(c, q.permissions, q.body), 201),
);
router.get(
  '/admissions/:id',
  validate(idp, 'params'),
  can('student_admission.view'),
  h((q, c) => svc.getAdmission(c, q.permissions, q.params.id)),
);
router.patch(
  '/admissions/:id',
  validate(idp, 'params'),
  validate(S.admissionPatch),
  can('student_admission.edit'),
  h((q, c) => svc.updateAdmission(c, q.permissions, q.params.id, q.body)),
);
router.post(
  '/admissions/:id/approve',
  validate(idp, 'params'),
  validate(S.note),
  can('student_admission.approve'),
  h((q, c) => svc.approveAdmission(c, q.permissions, q.params.id, q.body)),
);
router.post(
  '/admissions/:id/reject',
  validate(idp, 'params'),
  validate(S.reason),
  can('student_admission.reject'),
  h((q, c) => svc.rejectAdmission(c, q.permissions, q.params.id, q.body)),
);
router.post(
  '/admissions/:id/cancel',
  validate(idp, 'params'),
  validate(S.reason),
  can('student_admission.cancel'),
  h((q, c) => svc.cancelAdmission(c, q.permissions, q.params.id, q.body)),
);
router.post(
  '/admissions/:id/admit',
  validate(idp, 'params'),
  validate(S.admit),
  can('student.add'),
  h((q, c) => svc.admit(c, q.permissions, q.params.id, q.body), 201),
);

router.get(
  '/student-documents',
  can('student_document.view'),
  h((q, c) => svc.listDocuments(c, q.permissions, q.query)),
);
router.post(
  '/student-documents/signature',
  validate(S.docSig),
  can('student_document.add'),
  h((q, c) => svc.uploadSignature(c, q.permissions, q.body.studentId)),
);
router.post(
  '/student-documents',
  validate(S.doc),
  can('student_document.add'),
  h((q, c) => svc.addDocument(c, q.permissions, q.body), 201),
);
router.post(
  '/student-documents/:id/verify',
  validate(idp, 'params'),
  can('student_document.verify_documents'),
  h((q, c) => svc.reviewDocument(c, q.permissions, q.params.id, 'verified')),
);
router.post(
  '/student-documents/:id/reject',
  validate(idp, 'params'),
  validate(S.reason),
  can('student_document.verify_documents'),
  h((q, c) => svc.reviewDocument(c, q.permissions, q.params.id, 'rejected', q.body.reason)),
);
router.get(
  '/student-documents/:id/url',
  validate(idp, 'params'),
  can('student_document.view'),
  h((q, c) => svc.documentLink(c, q.permissions, q.params.id)),
);
router.delete(
  '/student-documents/:id',
  validate(idp, 'params'),
  can('student_document.delete'),
  h((q, c) => svc.deleteDocument(c, q.permissions, q.params.id)),
);
module.exports = router;
