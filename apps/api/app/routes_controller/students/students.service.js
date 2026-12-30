// Phase 9: students, guardians, admissions, documents. Sequelize models only.
// Hostel-scoped like infrastructure: a student belongs to a hostel (nullable until allocated); roles held for one hostel see only
// that hostel's students. Unassigned students are org-wide only.
const plans = require('../billing/plan.service');
const files = require('../files/files.service');
const { financialYear } = require('../billing/periods');
const { notFound, unprocessable, forbidden, conflict } = require('../../../utils/lib/errors');
const { page, like, unique, audit, scopeOf, needHostel } = require('../../helpers/tenantSql');
const { inScope, Op, destroyRow, countBy } = require('../../helpers/query');
const { nextSequence } = require('../../db/dbFunctions');
const {
  sequelize,
  Student,
  StudentStatusHistory,
  Guardian,
  StudentGuardian,
  StudentAdmission,
  StudentDocument,
  Hostel,
  RoomType,
  BedAllocation,
  FileAsset,
} = require('../../db/models');

const t = (ctx) => ({ transaction: ctx.transaction });
const org = (ctx, w = {}) => ({ organizationId: ctx.organizationId, ...w });
const lockRow = (ctx) => ({ transaction: ctx.transaction, lock: ctx.transaction.LOCK.UPDATE });
/** Drops undefined values only (null is a legitimate "clear this field"). */
const defined = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));
const hostelWhere = (ids, hostelId) =>
  ids
    ? hostelId
      ? { [Op.and]: [{ [Op.eq]: hostelId }, inScope(ids)] }
      : inScope(ids)
    : hostelId || undefined;
const dropUndef = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));

plans.registerUsage('max_students', (ctx) =>
  Student.count({ where: org(ctx, { status: { [Op.ne]: 'alumni' } }), ...t(ctx) }),
);
const nextNo = async (ctx, scope, prefix, width = 5) =>
  `${prefix}/${financialYear()}/${String(await nextSequence(ctx, scope, financialYear())).padStart(width, '0')}`;
/** Row-level access: a row with a hostel needs the right for that hostel; a row without one needs the org-wide right. */
const needRow = (perms, key, hostelId) => {
  if (hostelId) needHostel(perms, key, hostelId);
  else if (!perms.can(key))
    throw forbidden(
      'This record is not assigned to a hostel; organization-wide permission is required',
    );
};
const hasLiveBed = async (ctx, id) =>
  (await BedAllocation.count({
    where: org(ctx, { studentId: id, status: ['reserved', 'active'] }),
    ...t(ctx),
  })) > 0;
async function activeHostel(ctx, id) {
  if (!(await Hostel.count({ where: org(ctx, { id, status: 'active' }), ...t(ctx) })))
    throw notFound('Hostel not found');
}

// =============== students ===============
const STUDENT_INCLUDE = [
  { model: Hostel, as: 'hostel', attributes: ['name'], required: false, paranoid: false },
];
const studentDto = (s) => ({
  id: s.id,
  admission_no: s.admissionNo,
  full_name: s.fullName,
  gender: s.gender,
  dob: s.dob,
  mobile: s.mobile,
  email: s.email,
  blood_group: s.bloodGroup,
  address: s.address,
  city: s.city,
  state: s.state,
  pincode: s.pincode,
  institution: s.institution,
  course: s.course,
  year_of_study: s.yearOfStudy,
  hostel_id: s.hostelId,
  hostel_name: s.hostel?.name ?? null,
  photo_file_id: s.photoFileId,
  joined_on: s.joinedOn,
  status: s.status,
  admission_id: s.admissionId,
  created_at: s.created_at,
});
const studentRow = async (ctx, id) => {
  const s = await Student.findOne({ where: org(ctx, { id }), include: STUDENT_INCLUDE, ...t(ctx) });
  return s && studentDto(s);
};
async function mustStudent(ctx, id) {
  const s = await studentRow(ctx, id);
  if (!s) throw notFound('Student not found');
  return s;
}

async function listStudents(ctx, perms, q) {
  const ids = scopeOf(perms, 'student.view');
  const { limit, off, page: p } = page(q);
  const l = like(q.q);
  const where = org(
    ctx,
    dropUndef({
      hostelId: hostelWhere(ids, q.hostelId),
      status: ['active', 'inactive', 'blocked', 'alumni'].includes(q.status) ? q.status : undefined,
      gender: ['male', 'female', 'other'].includes(q.gender) ? q.gender : undefined,
    }),
  );
  if (l)
    where[Op.or] = [
      { fullName: { [Op.iLike]: l } },
      { admissionNo: { [Op.iLike]: l } },
      { mobile: { [Op.iLike]: l } },
    ];
  const { rows, count } = await Student.findAndCountAll({
    where,
    include: STUDENT_INCLUDE,
    order: [
      [sequelize.fn('lower', sequelize.col('Student.full_name')), 'ASC'],
      ['admissionNo', 'ASC'],
    ],
    limit,
    offset: off,
    ...t(ctx),
  });
  return { rows: rows.map(studentDto), meta: { page: p, limit, total: count } };
}
async function getStudent(ctx, perms, id) {
  const s = await mustStudent(ctx, id);
  needRow(perms, 'student.view', s.hostel_id);
  s.guardians = perms.can('guardian.view', { hostelId: s.hostel_id || undefined })
    ? await listLinks(ctx, id)
    : [];
  s.documents = perms.can('student_document.view', { hostelId: s.hostel_id || undefined })
    ? (
        await StudentDocument.findAll({
          where: org(ctx, { studentId: id }),
          attributes: ['id', 'docType', 'status', 'created_at'],
          order: [['created_at', 'DESC']],
          ...t(ctx),
        })
      ).map((d) => ({ id: d.id, doc_type: d.docType, status: d.status, created_at: d.created_at }))
    : [];
  s.history = (
    await StudentStatusHistory.findAll({
      where: org(ctx, { studentId: id }),
      order: [['created_at', 'DESC']],
      limit: 50,
      ...t(ctx),
    })
  ).map((h) => ({
    from_status: h.fromStatus,
    to_status: h.toStatus,
    reason: h.reason,
    created_at: h.created_at,
  }));
  return s;
}
/** Shared by direct admission and the admission workflow. Caller has already authorised `d.hostelId`. */
async function insertStudent(ctx, d, admissionId = null) {
  await plans.assertWithinLimit(ctx, 'max_students', 1);
  const admissionNo = await nextNo(ctx, 'student', 'ADM');
  const s = await unique(
    () =>
      Student.create(
        {
          organizationId: ctx.organizationId,
          admissionNo,
          fullName: d.fullName,
          gender: d.gender,
          dob: d.dob,
          mobile: d.mobile ?? null,
          email: d.email ?? null,
          bloodGroup: d.bloodGroup ?? null,
          address: d.address ?? null,
          city: d.city ?? null,
          state: d.state ?? null,
          pincode: d.pincode ?? null,
          institution: d.institution ?? null,
          course: d.course ?? null,
          yearOfStudy: d.yearOfStudy ?? null,
          hostelId: d.hostelId ?? null,
          joinedOn: d.joinedOn || new Date().toISOString().slice(0, 10),
          admissionId,
          createdBy: ctx.userId,
        },
        t(ctx),
      ),
    'A student with this mobile number already exists',
  );
  await StudentStatusHistory.create(
    {
      organizationId: ctx.organizationId,
      studentId: s.id,
      fromStatus: null,
      toStatus: 'active',
      reason: 'Admitted',
      actorUserId: ctx.userId,
    },
    t(ctx),
  );
  return s.id;
}
async function createStudent(ctx, perms, d) {
  needRow(perms, 'student.add', d.hostelId || null);
  if (d.hostelId) await activeHostel(ctx, d.hostelId);
  const id = await insertStudent(ctx, d);
  for (const g of d.guardians || []) await linkGuardian(ctx, perms, id, g, { skipAuth: true });
  await audit(ctx, 'create', 'student', id, null, {
    fullName: d.fullName,
    hostelId: d.hostelId || null,
    guardians: (d.guardians || []).length,
  });
  return studentRow(ctx, id);
}
async function updateStudent(ctx, perms, id, d) {
  const before = await mustStudent(ctx, id);
  needRow(perms, 'student.edit', before.hostel_id);
  if (
    ((d.hostelId !== undefined && d.hostelId !== before.hostel_id) ||
      (d.gender && d.gender !== before.gender)) &&
    (await hasLiveBed(ctx, id))
  )
    throw unprocessable('The student has a bed allocation; vacate or transfer first');
  if (d.hostelId !== undefined && d.hostelId !== before.hostel_id) {
    // moving between hostels needs rights on both sides
    needRow(perms, 'student.edit', d.hostelId || null);
    if (d.hostelId) await activeHostel(ctx, d.hostelId);
  }
  if (
    d.photoFileId &&
    !(await StudentDocument.count({
      where: org(ctx, { studentId: id, fileId: d.photoFileId, docType: 'photo' }),
      ...t(ctx),
    }))
  )
    throw unprocessable('Upload the photo as a student document first');
  const s = await Student.findOne({ where: org(ctx, { id }), ...t(ctx) });
  s.set(defined(d));
  await unique(() => s.save(t(ctx)), 'A student with this mobile number already exists');
  await audit(ctx, 'update', 'student', id, null, { changed: Object.keys(d) }); // field names only: no personal values in the audit trail
  return studentRow(ctx, id);
}
async function setStatus(ctx, perms, id, { status, reason }) {
  const s = await mustStudent(ctx, id);
  needRow(perms, 'student.edit', s.hostel_id);
  if (s.status === status) throw unprocessable(`Student is already ${status}`);
  if (status === 'alumni' && (await hasLiveBed(ctx, id)))
    throw unprocessable('The student still has a bed; vacate first');
  if (status === 'active' && s.status === 'alumni')
    await plans.assertWithinLimit(ctx, 'max_students', 1); // alumni do not count towards the plan
  await Student.update({ status }, { where: org(ctx, { id }), ...t(ctx) });
  await StudentStatusHistory.create(
    {
      organizationId: ctx.organizationId,
      studentId: id,
      fromStatus: s.status,
      toStatus: status,
      reason,
      actorUserId: ctx.userId,
    },
    t(ctx),
  );
  await audit(ctx, 'status', 'student', id, { status: s.status }, { status, reason });
  return studentRow(ctx, id);
}
async function deleteStudent(ctx, perms, id) {
  const s = await mustStudent(ctx, id);
  needRow(perms, 'student.delete', s.hostel_id);
  if (s.status === 'active')
    throw unprocessable('Mark the student inactive or alumni before deleting');
  if (await hasLiveBed(ctx, id)) throw unprocessable('The student still has a bed; vacate first');
  await destroyRow(ctx, Student, id, 'Not found');
  await audit(ctx, 'delete', 'student', id, { admission_no: s.admission_no });
  return { deleted: true };
}

// =============== guardians ===============
const guardianDto = (g) => ({
  id: g.id,
  full_name: g.fullName,
  mobile: g.mobile,
  email: g.email,
  occupation: g.occupation,
  address: g.address,
  created_at: g.created_at,
});
const guardianRow = async (ctx, id) => {
  const g = await Guardian.findOne({ where: org(ctx, { id }), ...t(ctx) });
  return g && guardianDto(g);
};
async function listLinks(ctx, studentId) {
  const links = await StudentGuardian.findAll({
    where: org(ctx, { studentId }),
    include: [{ model: Guardian, as: 'guardian', required: true }],
    ...t(ctx),
  });
  return links
    .sort(
      (a, b) =>
        Number(b.isPrimary) - Number(a.isPrimary) ||
        a.guardian.fullName.localeCompare(b.guardian.fullName),
    )
    .map((l) => ({
      link_id: l.id,
      relation: l.relation,
      is_primary: l.isPrimary,
      is_emergency: l.isEmergency,
      ...guardianDto(l.guardian),
    }));
}
/** Guardian ids that have a live student in one of the given hostels. */
async function guardianIdsIn(ctx, hostelIds, guardianId) {
  const links = await StudentGuardian.findAll({
    where: org(ctx, guardianId ? { guardianId } : {}),
    attributes: ['guardianId'],
    ...t(ctx),
    include: [
      {
        model: Student,
        as: 'student',
        attributes: [],
        required: true,
        where: { hostelId: inScope(hostelIds) },
      },
    ],
  });
  return [...new Set(links.map((x) => x.guardianId))];
}
/** Org-wide right, or the right for a hostel where this guardian has a student. */
async function needGuardian(ctx, perms, key, id) {
  if (perms.can(key)) return;
  const ids = perms.hostelIdsFor(key);
  if (ids.length && (await guardianIdsIn(ctx, ids, id)).length) return;
  throw forbidden('You do not have permission for this guardian');
}
async function listGuardians(ctx, perms, q) {
  const ids = scopeOf(perms, 'guardian.view');
  const { limit, off, page: p } = page(q);
  const l = like(q.q);
  const where = org(ctx);
  if (l) where[Op.or] = [{ fullName: { [Op.iLike]: l } }, { mobile: { [Op.iLike]: l } }];
  if (ids) where.id = inScope(await guardianIdsIn(ctx, ids));
  const { rows, count } = await Guardian.findAndCountAll({
    where,
    order: [[sequelize.fn('lower', sequelize.col('full_name')), 'ASC']],
    limit,
    offset: off,
    ...t(ctx),
  });
  const n = await countBy(
    StudentGuardian,
    org(ctx, { guardianId: rows.map((g) => g.id) }),
    'guardian_id',
    ctx,
  );
  return {
    rows: rows.map((g) => ({ ...guardianDto(g), students: n[g.id] || 0 })),
    meta: { page: p, limit, total: count },
  };
}
async function getGuardian(ctx, perms, id) {
  const g = await guardianRow(ctx, id);
  if (!g) throw notFound('Guardian not found');
  await needGuardian(ctx, perms, 'guardian.view', id);
  const ids = scopeOf(perms, 'student.view');
  const links = await StudentGuardian.findAll({
    where: org(ctx, { guardianId: id }),
    ...t(ctx),
    include: [
      {
        model: Student,
        as: 'student',
        attributes: ['id', 'fullName', 'admissionNo'],
        required: true,
        ...(ids ? { where: { hostelId: inScope(ids) } } : {}),
      },
    ],
  });
  g.students = links.map((l) => ({
    id: l.student.id,
    full_name: l.student.fullName,
    admission_no: l.student.admissionNo,
    relation: l.relation,
  }));
  return g;
}
const guardianFields = (d, ctx) => ({
  organizationId: ctx.organizationId,
  fullName: d.fullName,
  mobile: d.mobile,
  email: d.email ?? null,
  occupation: d.occupation ?? null,
  address: d.address ?? null,
  createdBy: ctx.userId,
});
async function createGuardian(ctx, perms, d) {
  if (!perms.can('guardian.add'))
    throw forbidden(
      'Guardians are created from a student record unless you hold organization-wide rights',
    );
  const g = await Guardian.create(guardianFields(d, ctx), t(ctx));
  await audit(ctx, 'create', 'guardian', g.id, null, { fullName: d.fullName });
  return guardianRow(ctx, g.id);
}
async function updateGuardian(ctx, perms, id, d) {
  const g = await Guardian.findOne({ where: org(ctx, { id }), ...t(ctx) });
  if (!g) throw notFound('Guardian not found');
  await needGuardian(ctx, perms, 'guardian.edit', id);
  g.set(defined(d));
  await g.save(t(ctx));
  await audit(ctx, 'update', 'guardian', id, null, { changed: Object.keys(d) });
  return guardianRow(ctx, id);
}
async function deleteGuardian(ctx, perms, id) {
  if (!(await guardianRow(ctx, id))) throw notFound('Guardian not found');
  await needGuardian(ctx, perms, 'guardian.delete', id);
  if (await StudentGuardian.count({ where: org(ctx, { guardianId: id }), ...t(ctx) }))
    throw unprocessable('Unlink this guardian from all students first');
  await destroyRow(ctx, Guardian, id, 'Not found');
  await audit(ctx, 'delete', 'guardian', id);
  return { deleted: true };
}
async function studentGuardians(ctx, perms, studentId) {
  const s = await mustStudent(ctx, studentId);
  needRow(perms, 'guardian.view', s.hostel_id);
  return listLinks(ctx, studentId);
}
/** Link an existing guardian (guardianId) or create one (guardian{...}). The first link is always primary; exactly one primary per student. */
async function linkGuardian(ctx, perms, studentId, d, { skipAuth = false } = {}) {
  const s = await mustStudent(ctx, studentId);
  if (!skipAuth) needRow(perms, 'guardian.add', s.hostel_id);
  let gid = d.guardianId;
  if (gid) {
    if (!(await guardianRow(ctx, gid))) throw notFound('Guardian not found');
  } else gid = (await Guardian.create(guardianFields(d.guardian, ctx), t(ctx))).id;
  const existing = await StudentGuardian.count({ where: org(ctx, { studentId }), ...t(ctx) });
  const primary = existing === 0 ? true : !!d.isPrimary;
  if (primary && existing)
    await StudentGuardian.update(
      { isPrimary: false },
      { where: org(ctx, { studentId, isPrimary: true }), ...t(ctx) },
    );
  const link = await unique(
    () =>
      StudentGuardian.create(
        {
          organizationId: ctx.organizationId,
          studentId,
          guardianId: gid,
          relation: d.relation,
          isPrimary: primary,
          isEmergency: !!d.isEmergency,
        },
        t(ctx),
      ),
    'This guardian is already linked to the student',
  );
  await audit(ctx, 'link', 'student_guardian', link.id, null, {
    studentId,
    guardianId: gid,
    relation: d.relation,
    primary,
  });
  return (await listLinks(ctx, studentId)).find((x) => x.link_id === link.id);
}
async function updateLink(ctx, perms, studentId, linkId, d) {
  const s = await mustStudent(ctx, studentId);
  needRow(perms, 'guardian.edit', s.hostel_id);
  const l = await StudentGuardian.findOne({
    where: org(ctx, { id: linkId, studentId }),
    ...t(ctx),
  });
  if (!l) throw notFound('Link not found');
  if (d.isPrimary === false && l.isPrimary)
    throw unprocessable('Choose another primary guardian instead');
  if (d.isPrimary)
    await StudentGuardian.update(
      { isPrimary: false },
      { where: org(ctx, { studentId, isPrimary: true }), ...t(ctx) },
    );
  l.set({
    relation: d.relation ?? l.relation,
    isPrimary: d.isPrimary ?? l.isPrimary,
    isEmergency: d.isEmergency ?? l.isEmergency,
  });
  await l.save(t(ctx));
  await audit(ctx, 'update_link', 'student_guardian', linkId, null, { changed: Object.keys(d) });
  return (await listLinks(ctx, studentId)).find((x) => x.link_id === linkId);
}
async function unlinkGuardian(ctx, perms, studentId, linkId) {
  const s = await mustStudent(ctx, studentId);
  needRow(perms, 'guardian.delete', s.hostel_id);
  const l = await StudentGuardian.findOne({
    where: org(ctx, { id: linkId, studentId }),
    ...t(ctx),
  });
  if (!l) throw notFound('Link not found');
  const others = await StudentGuardian.count({
    where: org(ctx, { studentId, id: { [Op.ne]: linkId } }),
    ...t(ctx),
  });
  if (l.isPrimary && others)
    throw unprocessable('Make another guardian primary before unlinking this one');
  await destroyRow(ctx, StudentGuardian, linkId, 'Not found');
  await audit(ctx, 'unlink', 'student_guardian', linkId, null, {
    studentId,
    guardianId: l.guardianId,
  });
  return { unlinked: true };
}

// =============== admissions ===============
const ADM_INCLUDE = [
  { model: Hostel, as: 'hostel', attributes: ['name'], required: false, paranoid: false },
  { model: RoomType, as: 'roomType', attributes: ['name'], required: false, paranoid: false },
];
const admDto = (a) => ({
  id: a.id,
  application_no: a.applicationNo,
  full_name: a.fullName,
  gender: a.gender,
  dob: a.dob,
  mobile: a.mobile,
  email: a.email,
  institution: a.institution,
  course: a.course,
  year_of_study: a.yearOfStudy,
  guardian_name: a.guardianName,
  guardian_mobile: a.guardianMobile,
  guardian_relation: a.guardianRelation,
  hostel_id: a.hostelId,
  hostel_name: a.hostel?.name ?? null,
  room_type_id: a.roomTypeId,
  room_type: a.roomType?.name ?? null,
  expected_join_date: a.expectedJoinDate,
  notes: a.notes,
  status: a.status,
  decided_at: a.decidedAt,
  decision_note: a.decisionNote,
  student_id: a.studentId,
  created_at: a.created_at,
});
const admissionRow = async (ctx, id) => {
  const a = await StudentAdmission.findOne({
    where: org(ctx, { id }),
    include: ADM_INCLUDE,
    ...t(ctx),
  });
  return a && admDto(a);
};
async function mustAdmission(ctx, id) {
  const a = await admissionRow(ctx, id);
  if (!a) throw notFound('Application not found');
  return a;
}
async function listAdmissions(ctx, perms, q) {
  const ids = scopeOf(perms, 'student_admission.view');
  const { limit, off, page: p } = page(q);
  const l = like(q.q);
  const where = org(
    ctx,
    dropUndef({
      hostelId: hostelWhere(ids, q.hostelId),
      status: ['submitted', 'approved', 'rejected', 'cancelled', 'admitted'].includes(q.status)
        ? q.status
        : undefined,
    }),
  );
  if (l)
    where[Op.or] = [
      { fullName: { [Op.iLike]: l } },
      { applicationNo: { [Op.iLike]: l } },
      { mobile: { [Op.iLike]: l } },
    ];
  const { rows, count } = await StudentAdmission.findAndCountAll({
    where,
    include: ADM_INCLUDE,
    order: [['created_at', 'DESC']],
    limit,
    offset: off,
    ...t(ctx),
  });
  return { rows: rows.map(admDto), meta: { page: p, limit, total: count } };
}
async function getAdmission(ctx, perms, id) {
  const a = await mustAdmission(ctx, id);
  needRow(perms, 'student_admission.view', a.hostel_id);
  return a;
}
async function checkPreferences(ctx, d) {
  if (d.hostelId) await activeHostel(ctx, d.hostelId);
  if (d.roomTypeId && !(await RoomType.count({ where: org(ctx, { id: d.roomTypeId }), ...t(ctx) })))
    throw notFound('Room type not found');
}
async function createAdmission(ctx, perms, d) {
  needRow(perms, 'student_admission.add', d.hostelId || null);
  await checkPreferences(ctx, d);
  const applicationNo = await nextNo(ctx, 'admission', 'APP');
  const a = await StudentAdmission.create(
    {
      ...Object.fromEntries(Object.entries(d).filter(([, v]) => v !== undefined)),
      organizationId: ctx.organizationId,
      applicationNo,
      createdBy: ctx.userId,
    },
    t(ctx),
  );
  await audit(ctx, 'create', 'admission', a.id, null, { applicationNo, fullName: d.fullName });
  return admissionRow(ctx, a.id);
}
async function updateAdmission(ctx, perms, id, d) {
  const a = await mustAdmission(ctx, id);
  needRow(perms, 'student_admission.edit', a.hostel_id);
  if (a.status !== 'submitted')
    throw unprocessable(`A ${a.status} application can no longer be edited`);
  if (d.hostelId !== undefined && d.hostelId !== a.hostel_id)
    needRow(perms, 'student_admission.edit', d.hostelId || null);
  await checkPreferences(ctx, d);
  const fields = defined(d);
  if (!Object.keys(fields).length) throw unprocessable('Nothing to update');
  await StudentAdmission.update(fields, { where: org(ctx, { id }), ...t(ctx) });
  await audit(ctx, 'update', 'admission', id, null, { changed: Object.keys(d) });
  return admissionRow(ctx, id);
}
/** Workflow transitions are decided under a row lock so two reviewers can't both act on one application. */
async function transition(ctx, perms, id, key, from, to, { note, required } = {}) {
  const a = await mustAdmission(ctx, id);
  needRow(perms, key, a.hostel_id);
  const cur = await StudentAdmission.findOne({ where: org(ctx, { id }), ...lockRow(ctx) });
  if (!from.includes(cur.status))
    throw unprocessable(
      `Application is ${cur.status}; cannot ${to === 'approved' ? 'approve' : to === 'rejected' ? 'reject' : 'cancel'} it`,
    );
  if (required && !note) throw unprocessable('A reason is required');
  const prev = cur.status;
  cur.set({ status: to, decidedBy: ctx.userId, decidedAt: new Date(), decisionNote: note || null });
  await cur.save(t(ctx));
  await audit(ctx, to, 'admission', id, { status: prev }, { status: to, note });
  return admissionRow(ctx, id);
}
const approveAdmission = (ctx, perms, id, d) =>
  transition(ctx, perms, id, 'student_admission.approve', ['submitted'], 'approved', {
    note: d.note,
  });
const rejectAdmission = (ctx, perms, id, d) =>
  transition(ctx, perms, id, 'student_admission.reject', ['submitted', 'approved'], 'rejected', {
    note: d.reason,
    required: true,
  });
const cancelAdmission = (ctx, perms, id, d) =>
  transition(ctx, perms, id, 'student_admission.cancel', ['submitted', 'approved'], 'cancelled', {
    note: d.reason,
    required: true,
  });
/** approved -> admitted: creates the student (and the guardian from the application) in one transaction. */
async function admit(ctx, perms, id, d = {}) {
  const a = await mustAdmission(ctx, id);
  const hostelId = d.hostelId ?? a.hostel_id ?? null;
  needRow(perms, 'student.add', hostelId);
  needRow(perms, 'student_admission.view', a.hostel_id);
  const cur = await StudentAdmission.findOne({ where: org(ctx, { id }), ...lockRow(ctx) });
  if (cur.status !== 'approved')
    throw unprocessable(`Only an approved application can be admitted (this one is ${cur.status})`);
  if (hostelId) await activeHostel(ctx, hostelId);
  const sid = await insertStudent(
    ctx,
    {
      fullName: a.full_name,
      gender: a.gender,
      dob: a.dob,
      mobile: a.mobile,
      email: a.email,
      institution: a.institution,
      course: a.course,
      yearOfStudy: a.year_of_study,
      hostelId,
      joinedOn: d.joinedOn || a.expected_join_date || null,
    },
    id,
  );
  if (a.guardian_name && a.guardian_mobile)
    await linkGuardian(
      ctx,
      perms,
      sid,
      {
        guardian: { fullName: a.guardian_name, mobile: a.guardian_mobile },
        relation: a.guardian_relation || 'guardian',
        isEmergency: true,
      },
      { skipAuth: true },
    );
  cur.set({ status: 'admitted', studentId: sid });
  await cur.save(t(ctx));
  await audit(
    ctx,
    'admit',
    'admission',
    id,
    { status: 'approved' },
    { status: 'admitted', studentId: sid },
  );
  return { admission: await admissionRow(ctx, id), student: await studentRow(ctx, sid) };
}

// =============== documents ===============
const DOC_INCLUDE = (where) => [
  {
    model: Student,
    as: 'student',
    attributes: ['fullName', 'admissionNo', 'hostelId'],
    required: true,
    ...(where ? { where } : {}),
  },
  {
    model: FileAsset,
    as: 'file',
    attributes: ['originalFilename', 'format', 'bytes'],
    required: true,
    paranoid: false,
  },
];
const docDto = (d) => ({
  id: d.id,
  student_id: d.studentId,
  student_name: d.student.fullName,
  admission_no: d.student.admissionNo,
  hostel_id: d.student.hostelId,
  doc_type: d.docType,
  status: d.status,
  verified_at: d.verifiedAt,
  reject_reason: d.rejectReason,
  created_at: d.created_at,
  original_filename: d.file.originalFilename,
  format: d.file.format,
  bytes: d.file.bytes,
});
const docRow = async (ctx, id) => {
  const d = await StudentDocument.findOne({
    where: org(ctx, { id }),
    include: DOC_INCLUDE(),
    ...t(ctx),
  });
  return d && docDto(d);
};
async function mustDoc(ctx, id) {
  const d = await docRow(ctx, id);
  if (!d) throw notFound('Document not found');
  return d;
}
async function listDocuments(ctx, perms, q) {
  const ids = scopeOf(perms, 'student_document.view');
  const { limit, off, page: p } = page(q);
  const where = org(
    ctx,
    dropUndef({
      studentId: q.studentId || undefined,
      status: ['pending', 'verified', 'rejected'].includes(q.status) ? q.status : undefined,
      docType: q.docType || undefined,
    }),
  );
  const { rows, count } = await StudentDocument.findAndCountAll({
    where,
    include: DOC_INCLUDE(ids ? { hostelId: inScope(ids) } : null),
    order: [['created_at', 'DESC']],
    limit,
    offset: off,
    ...t(ctx),
  });
  return { rows: rows.map(docDto), meta: { page: p, limit, total: count } };
}
async function uploadSignature(ctx, perms, studentId) {
  const s = await mustStudent(ctx, studentId);
  needRow(perms, 'student_document.add', s.hostel_id);
  return files.signature(ctx, 'student_document');
}
async function addDocument(ctx, perms, d) {
  const s = await mustStudent(ctx, d.studentId);
  needRow(perms, 'student_document.add', s.hostel_id);
  const fileId = await files.register(ctx, 'student_document', d.upload);
  const row = await StudentDocument.create(
    {
      organizationId: ctx.organizationId,
      studentId: d.studentId,
      docType: d.docType,
      fileId,
      createdBy: ctx.userId,
    },
    t(ctx),
  );
  await audit(ctx, 'create', 'student_document', row.id, null, {
    studentId: d.studentId,
    docType: d.docType,
  });
  return docRow(ctx, row.id);
}
async function reviewDocument(ctx, perms, id, decision, reason) {
  const d = await mustDoc(ctx, id);
  needRow(perms, 'student_document.verify_documents', d.hostel_id);
  if (d.status !== 'pending') throw unprocessable(`Document is already ${d.status}`);
  if (decision === 'rejected' && !reason) throw unprocessable('A reason is required');
  await StudentDocument.update(
    {
      status: decision,
      verifiedBy: ctx.userId,
      verifiedAt: new Date(),
      rejectReason: decision === 'rejected' ? reason : null,
    },
    { where: org(ctx, { id }), ...t(ctx) },
  );
  await audit(
    ctx,
    decision === 'verified' ? 'verify' : 'reject',
    'student_document',
    id,
    { status: 'pending' },
    { status: decision, reason },
  );
  return docRow(ctx, id);
}
async function deleteDocument(ctx, perms, id) {
  const d = await mustDoc(ctx, id);
  needRow(perms, 'student_document.delete', d.hostel_id);
  if (d.status === 'verified') throw unprocessable('A verified document cannot be deleted');
  await destroyRow(ctx, StudentDocument, id, 'Not found');
  await audit(ctx, 'delete', 'student_document', id);
  return { deleted: true };
}
/** Viewing a document is itself audited (it is personal data). */
async function documentLink(ctx, perms, id) {
  const d = await mustDoc(ctx, id);
  needRow(perms, 'student_document.view', d.hostel_id);
  const f = await StudentDocument.findOne({
    where: org(ctx, { id }),
    attributes: ['fileId'],
    ...t(ctx),
  });
  const link = await files.downloadLink(ctx, f.fileId);
  await audit(ctx, 'view_file', 'student_document', id, null, { studentId: d.student_id });
  return link;
}
module.exports = {
  listStudents,
  getStudent,
  createStudent,
  updateStudent,
  setStatus,
  deleteStudent,
  listGuardians,
  getGuardian,
  createGuardian,
  updateGuardian,
  deleteGuardian,
  studentGuardians,
  linkGuardian,
  updateLink,
  unlinkGuardian,
  listAdmissions,
  getAdmission,
  createAdmission,
  updateAdmission,
  approveAdmission,
  rejectAdmission,
  cancelAdmission,
  admit,
  listDocuments,
  uploadSignature,
  addDocument,
  reviewDocument,
  deleteDocument,
  documentLink,
  conflict,
  sequelize,
};
