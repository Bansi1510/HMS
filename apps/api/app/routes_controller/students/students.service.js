// Phase 9: students, guardians, admissions, documents. Hostel-scoped like infrastructure: a student belongs to a hostel
// (nullable until allocated); roles held for one hostel see only that hostel's students. Unassigned students are org-wide only.
const plans = require('../billing/plan.service');
const files = require('../files/files.service');
const { financialYear } = require('../billing/periods');
const { notFound, unprocessable, forbidden, conflict } = require('../../../utils/lib/errors');
const { sel, run, one, countOf, page, like, unique, audit, scopeOf, needHostel, softDelete, sequelize } = require('../../helpers/tenantSql');

plans.registerUsage('max_students', (ctx) => countOf(ctx, "SELECT count(*)::int n FROM students WHERE organization_id=:o AND deleted_at IS NULL AND status <> 'alumni'"));
const nextNo = async (ctx, scope, prefix, width = 5) => { const { n } = await one(ctx, 'SELECT next_sequence(:o::uuid, :scope, :fy) AS n', { scope, fy: financialYear() }); return `${prefix}/${financialYear()}/${String(n).padStart(width, '0')}`; };
/** Row-level access: a row with a hostel needs the right for that hostel; a row without one needs the org-wide right. */
const needRow = (perms, key, hostelId) => { if (hostelId) needHostel(perms, key, hostelId); else if (!perms.can(key)) throw forbidden('This record is not assigned to a hostel; organization-wide permission is required'); };
const clean = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));
const hasLiveBed = async (ctx, id) => (await countOf(ctx, "SELECT count(*)::int n FROM bed_allocations WHERE organization_id=:o AND student_id=:id AND status IN ('reserved','active')", { id })) > 0;
async function activeHostel(ctx, id) {
  const h = await one(ctx, "SELECT id FROM hostels WHERE organization_id=:o AND id=:id AND deleted_at IS NULL AND status='active'", { id });
  if (!h) throw notFound('Hostel not found');
}

// =============== students ===============
const SC = `s.id, s.admission_no, s.full_name, s.gender, s.dob::text AS dob, s.mobile, s.email, s.blood_group, s.address, s.city, s.state, s.pincode, s.institution, s.course, s.year_of_study,
  s.hostel_id, h.name AS hostel_name, s.photo_file_id, s.joined_on::text AS joined_on, s.status, s.admission_id, s.created_at`;
const sFrom = 'students s LEFT JOIN hostels h ON h.organization_id=s.organization_id AND h.id=s.hostel_id';
const studentRow = (ctx, id) => one(ctx, `SELECT ${SC} FROM ${sFrom} WHERE s.organization_id=:o AND s.id=:id AND s.deleted_at IS NULL`, { id });
async function mustStudent(ctx, id) { const s = await studentRow(ctx, id); if (!s) throw notFound('Student not found'); return s; }

async function listStudents(ctx, perms, q) {
  const ids = scopeOf(perms, 'student.view'); const { limit, off, page: p } = page(q); const l = like(q.q);
  const where = `s.organization_id=:o AND s.deleted_at IS NULL AND (:ids::uuid[] IS NULL OR s.hostel_id = ANY(:ids::uuid[])) AND (:hostel::uuid IS NULL OR s.hostel_id=:hostel)
    AND (:status::text IS NULL OR s.status=:status) AND (:gender::text IS NULL OR s.gender=:gender) AND (:l::text IS NULL OR s.full_name ILIKE :l OR s.admission_no ILIKE :l OR s.mobile ILIKE :l)`;
  const r = { ids, hostel: q.hostelId || null, status: ['active', 'inactive', 'blocked', 'alumni'].includes(q.status) ? q.status : null, gender: ['male', 'female', 'other'].includes(q.gender) ? q.gender : null, l, limit, off };
  return { rows: await sel(ctx, `SELECT ${SC} FROM ${sFrom} WHERE ${where} ORDER BY lower(s.full_name), s.admission_no LIMIT :limit OFFSET :off`, r), meta: { page: p, limit, total: await countOf(ctx, `SELECT count(*)::int n FROM students s WHERE ${where}`, r) } };
}
async function getStudent(ctx, perms, id) {
  const s = await mustStudent(ctx, id); needRow(perms, 'student.view', s.hostel_id);
  s.guardians = perms.can('guardian.view', { hostelId: s.hostel_id || undefined }) ? await listLinks(ctx, id) : [];
  s.documents = perms.can('student_document.view', { hostelId: s.hostel_id || undefined }) ? await sel(ctx, 'SELECT id, doc_type, status, created_at FROM student_documents WHERE organization_id=:o AND student_id=:id AND deleted_at IS NULL ORDER BY created_at DESC', { id }) : [];
  s.history = await sel(ctx, 'SELECT from_status, to_status, reason, created_at FROM student_status_history WHERE organization_id=:o AND student_id=:id ORDER BY created_at DESC LIMIT 50', { id });
  return s;
}
const PERSONAL = ['fullName', 'gender', 'dob', 'mobile', 'email', 'bloodGroup', 'address', 'city', 'state', 'pincode', 'institution', 'course', 'yearOfStudy'];
/** Shared by direct admission and the admission workflow. Caller has already authorised `d.hostelId`. */
async function insertStudent(ctx, d, admissionId = null) {
  await plans.assertWithinLimit(ctx, 'max_students', 1);
  const admissionNo = await nextNo(ctx, 'student', 'ADM');
  const s = await unique(() => one(ctx, `INSERT INTO students (organization_id, admission_no, full_name, gender, dob, mobile, email, blood_group, address, city, state, pincode, institution, course, year_of_study, hostel_id, joined_on, admission_id, created_by)
    VALUES (:o,:admissionNo,:fullName,:gender,:dob,:mobile,:email,:bloodGroup,:address,:city,:state,:pincode,:institution,:course,:yearOfStudy,:hostelId,COALESCE(:joinedOn::date, CURRENT_DATE),:admissionId,:u) RETURNING id`,
  { admissionNo, hostelId: null, joinedOn: null, mobile: null, email: null, bloodGroup: null, address: null, city: null, state: null, pincode: null, institution: null, course: null, yearOfStudy: null, ...d, admissionId, u: ctx.userId }), 'A student with this mobile number already exists');
  await run(ctx, "INSERT INTO student_status_history (organization_id, student_id, from_status, to_status, reason, actor_user_id) VALUES (:o,:id,NULL,'active','Admitted',:u)", { id: s.id, u: ctx.userId });
  return s.id;
}
async function createStudent(ctx, perms, d) {
  needRow(perms, 'student.add', d.hostelId || null);
  if (d.hostelId) await activeHostel(ctx, d.hostelId);
  const id = await insertStudent(ctx, d);
  for (const g of d.guardians || []) await linkGuardian(ctx, perms, id, g, { skipAuth: true });
  await audit(ctx, 'create', 'student', id, null, { fullName: d.fullName, hostelId: d.hostelId || null, guardians: (d.guardians || []).length });
  return studentRow(ctx, id);
}
async function updateStudent(ctx, perms, id, d) {
  const before = await mustStudent(ctx, id); needRow(perms, 'student.edit', before.hostel_id);
  if (((d.hostelId !== undefined && d.hostelId !== before.hostel_id) || (d.gender && d.gender !== before.gender)) && await hasLiveBed(ctx, id)) throw unprocessable('The student has a bed allocation; vacate or transfer first');
  if (d.hostelId !== undefined && d.hostelId !== before.hostel_id) { // moving between hostels needs rights on both sides
    needRow(perms, 'student.edit', d.hostelId || null);
    if (d.hostelId) await activeHostel(ctx, d.hostelId);
  }
  if (d.photoFileId) {
    if (!(await one(ctx, "SELECT id FROM student_documents WHERE organization_id=:o AND student_id=:id AND file_id=:f AND doc_type='photo' AND deleted_at IS NULL", { id, f: d.photoFileId }))) throw unprocessable('Upload the photo as a student document first');
  }
  const m = { fullName: before.full_name, gender: before.gender, dob: before.dob, mobile: before.mobile, email: before.email, bloodGroup: before.blood_group, address: before.address, city: before.city, state: before.state, pincode: before.pincode,
    institution: before.institution, course: before.course, yearOfStudy: before.year_of_study, hostelId: before.hostel_id, photoFileId: before.photo_file_id, ...clean(d) };
  await unique(() => run(ctx, `UPDATE students SET full_name=:fullName, gender=:gender, dob=:dob, mobile=:mobile, email=:email, blood_group=:bloodGroup, address=:address, city=:city, state=:state, pincode=:pincode,
    institution=:institution, course=:course, year_of_study=:yearOfStudy, hostel_id=:hostelId, photo_file_id=:photoFileId WHERE organization_id=:o AND id=:id`, { id, ...m }), 'A student with this mobile number already exists');
  await audit(ctx, 'update', 'student', id, null, { changed: Object.keys(d) }); // field names only: no personal values in the audit trail
  return studentRow(ctx, id);
}
async function setStatus(ctx, perms, id, { status, reason }) {
  const s = await mustStudent(ctx, id); needRow(perms, 'student.edit', s.hostel_id);
  if (s.status === status) throw unprocessable(`Student is already ${status}`);
  if (status === 'alumni' && await hasLiveBed(ctx, id)) throw unprocessable('The student still has a bed; vacate first');
  if (status === 'active' && s.status === 'alumni') await plans.assertWithinLimit(ctx, 'max_students', 1); // alumni do not count towards the plan
  await run(ctx, 'UPDATE students SET status=:status WHERE organization_id=:o AND id=:id', { id, status });
  await run(ctx, 'INSERT INTO student_status_history (organization_id, student_id, from_status, to_status, reason, actor_user_id) VALUES (:o,:id,:from,:status,:reason,:u)', { id, from: s.status, status, reason, u: ctx.userId });
  await audit(ctx, 'status', 'student', id, { status: s.status }, { status, reason });
  return studentRow(ctx, id);
}
async function deleteStudent(ctx, perms, id) {
  const s = await mustStudent(ctx, id); needRow(perms, 'student.delete', s.hostel_id);
  if (s.status === 'active') throw unprocessable('Mark the student inactive or alumni before deleting');
  if (await hasLiveBed(ctx, id)) throw unprocessable('The student still has a bed; vacate first');
  await softDelete(ctx, 'students', id); await audit(ctx, 'delete', 'student', id, { admission_no: s.admission_no }); return { deleted: true };
}

// =============== guardians ===============
const GC = 'g.id, g.full_name, g.mobile, g.email, g.occupation, g.address, g.created_at';
const linkSql = `SELECT sg.id AS link_id, sg.relation, sg.is_primary, sg.is_emergency, ${GC} FROM student_guardians sg JOIN guardians g ON g.organization_id=sg.organization_id AND g.id=sg.guardian_id
  WHERE sg.organization_id=:o AND sg.student_id=:id AND sg.deleted_at IS NULL AND g.deleted_at IS NULL ORDER BY sg.is_primary DESC, g.full_name`;
const listLinks = (ctx, studentId) => sel(ctx, linkSql, { id: studentId });
const guardianRow = (ctx, id) => one(ctx, `SELECT ${GC} FROM guardians g WHERE g.organization_id=:o AND g.id=:id AND g.deleted_at IS NULL`, { id });
/** Org-wide right, or the right for a hostel where this guardian has a student. */
async function needGuardian(ctx, perms, key, id) {
  if (perms.can(key)) return;
  const ids = perms.hostelIdsFor(key);
  if (ids.length && (await countOf(ctx, `SELECT count(*)::int n FROM student_guardians sg JOIN students s ON s.organization_id=sg.organization_id AND s.id=sg.student_id
    WHERE sg.organization_id=:o AND sg.guardian_id=:id AND sg.deleted_at IS NULL AND s.deleted_at IS NULL AND s.hostel_id = ANY(:ids::uuid[])`, { id, ids }))) return;
  throw forbidden('You do not have permission for this guardian');
}
async function listGuardians(ctx, perms, q) {
  const ids = scopeOf(perms, 'guardian.view'); const { limit, off, page: p } = page(q); const l = like(q.q);
  const where = `g.organization_id=:o AND g.deleted_at IS NULL AND (:l::text IS NULL OR g.full_name ILIKE :l OR g.mobile ILIKE :l)
    AND (:ids::uuid[] IS NULL OR EXISTS (SELECT 1 FROM student_guardians sg JOIN students s ON s.organization_id=sg.organization_id AND s.id=sg.student_id WHERE sg.organization_id=g.organization_id AND sg.guardian_id=g.id AND sg.deleted_at IS NULL AND s.deleted_at IS NULL AND s.hostel_id = ANY(:ids::uuid[])))`;
  return { rows: await sel(ctx, `SELECT ${GC}, (SELECT count(*)::int FROM student_guardians sg WHERE sg.organization_id=g.organization_id AND sg.guardian_id=g.id AND sg.deleted_at IS NULL) AS students FROM guardians g WHERE ${where} ORDER BY lower(g.full_name) LIMIT :limit OFFSET :off`, { ids, l, limit, off }),
    meta: { page: p, limit, total: await countOf(ctx, `SELECT count(*)::int n FROM guardians g WHERE ${where}`, { ids, l }) } };
}
async function getGuardian(ctx, perms, id) {
  const g = await guardianRow(ctx, id); if (!g) throw notFound('Guardian not found'); await needGuardian(ctx, perms, 'guardian.view', id);
  g.students = await sel(ctx, `SELECT s.id, s.full_name, s.admission_no, sg.relation FROM student_guardians sg JOIN students s ON s.organization_id=sg.organization_id AND s.id=sg.student_id
    WHERE sg.organization_id=:o AND sg.guardian_id=:id AND sg.deleted_at IS NULL AND s.deleted_at IS NULL AND (:ids::uuid[] IS NULL OR s.hostel_id = ANY(:ids::uuid[]))`, { id, ids: scopeOf(perms, 'student.view') ?? null });
  return g;
}
async function createGuardian(ctx, perms, d) {
  if (!perms.can('guardian.add')) throw forbidden('Guardians are created from a student record unless you hold organization-wide rights');
  const g = await one(ctx, 'INSERT INTO guardians (organization_id, full_name, mobile, email, occupation, address, created_by) VALUES (:o,:fullName,:mobile,:email,:occupation,:address,:u) RETURNING id', { email: null, occupation: null, address: null, ...d, u: ctx.userId });
  await audit(ctx, 'create', 'guardian', g.id, null, { fullName: d.fullName }); return guardianRow(ctx, g.id);
}
async function updateGuardian(ctx, perms, id, d) {
  const before = await guardianRow(ctx, id); if (!before) throw notFound('Guardian not found'); await needGuardian(ctx, perms, 'guardian.edit', id);
  const m = { fullName: before.full_name, mobile: before.mobile, email: before.email, occupation: before.occupation, address: before.address, ...clean(d) };
  await run(ctx, 'UPDATE guardians SET full_name=:fullName, mobile=:mobile, email=:email, occupation=:occupation, address=:address WHERE organization_id=:o AND id=:id', { id, ...m });
  await audit(ctx, 'update', 'guardian', id, null, { changed: Object.keys(d) }); return guardianRow(ctx, id);
}
async function deleteGuardian(ctx, perms, id) {
  if (!(await guardianRow(ctx, id))) throw notFound('Guardian not found'); await needGuardian(ctx, perms, 'guardian.delete', id);
  if (await countOf(ctx, 'SELECT count(*)::int n FROM student_guardians WHERE organization_id=:o AND guardian_id=:id AND deleted_at IS NULL', { id })) throw unprocessable('Unlink this guardian from all students first');
  await softDelete(ctx, 'guardians', id); await audit(ctx, 'delete', 'guardian', id); return { deleted: true };
}
async function studentGuardians(ctx, perms, studentId) {
  const s = await mustStudent(ctx, studentId); needRow(perms, 'guardian.view', s.hostel_id); return listLinks(ctx, studentId);
}
/** Link an existing guardian (guardianId) or create one (guardian{...}). The first link is always primary; exactly one primary per student. */
async function linkGuardian(ctx, perms, studentId, d, { skipAuth = false } = {}) {
  const s = await mustStudent(ctx, studentId); if (!skipAuth) needRow(perms, 'guardian.add', s.hostel_id);
  let gid = d.guardianId;
  if (gid) { if (!(await guardianRow(ctx, gid))) throw notFound('Guardian not found'); }
  else gid = (await one(ctx, 'INSERT INTO guardians (organization_id, full_name, mobile, email, occupation, address, created_by) VALUES (:o,:fullName,:mobile,:email,:occupation,:address,:u) RETURNING id',
    { email: null, occupation: null, address: null, ...d.guardian, u: ctx.userId })).id;
  const existing = await countOf(ctx, 'SELECT count(*)::int n FROM student_guardians WHERE organization_id=:o AND student_id=:id AND deleted_at IS NULL', { id: studentId });
  const primary = existing === 0 ? true : !!d.isPrimary;
  if (primary && existing) await run(ctx, 'UPDATE student_guardians SET is_primary=false WHERE organization_id=:o AND student_id=:id AND is_primary AND deleted_at IS NULL', { id: studentId });
  const link = await unique(() => one(ctx, 'INSERT INTO student_guardians (organization_id, student_id, guardian_id, relation, is_primary, is_emergency) VALUES (:o,:sid,:gid,:relation,:primary,:emergency) RETURNING id',
    { sid: studentId, gid, relation: d.relation, primary, emergency: !!d.isEmergency }), 'This guardian is already linked to the student');
  await audit(ctx, 'link', 'student_guardian', link.id, null, { studentId, guardianId: gid, relation: d.relation, primary });
  return (await listLinks(ctx, studentId)).find((x) => x.link_id === link.id);
}
async function updateLink(ctx, perms, studentId, linkId, d) {
  const s = await mustStudent(ctx, studentId); needRow(perms, 'guardian.edit', s.hostel_id);
  const l = await one(ctx, 'SELECT * FROM student_guardians WHERE organization_id=:o AND id=:linkId AND student_id=:id AND deleted_at IS NULL', { id: studentId, linkId }); if (!l) throw notFound('Link not found');
  if (d.isPrimary === false && l.is_primary) throw unprocessable('Choose another primary guardian instead');
  if (d.isPrimary) await run(ctx, 'UPDATE student_guardians SET is_primary=false WHERE organization_id=:o AND student_id=:id AND is_primary AND deleted_at IS NULL', { id: studentId });
  await run(ctx, 'UPDATE student_guardians SET relation=:relation, is_primary=:primary, is_emergency=:emergency WHERE organization_id=:o AND id=:linkId',
    { linkId, relation: d.relation ?? l.relation, primary: d.isPrimary ?? l.is_primary, emergency: d.isEmergency ?? l.is_emergency });
  await audit(ctx, 'update_link', 'student_guardian', linkId, null, { changed: Object.keys(d) });
  return (await listLinks(ctx, studentId)).find((x) => x.link_id === linkId);
}
async function unlinkGuardian(ctx, perms, studentId, linkId) {
  const s = await mustStudent(ctx, studentId); needRow(perms, 'guardian.delete', s.hostel_id);
  const l = await one(ctx, 'SELECT * FROM student_guardians WHERE organization_id=:o AND id=:linkId AND student_id=:id AND deleted_at IS NULL', { id: studentId, linkId }); if (!l) throw notFound('Link not found');
  const others = await countOf(ctx, 'SELECT count(*)::int n FROM student_guardians WHERE organization_id=:o AND student_id=:id AND deleted_at IS NULL AND id <> :linkId', { id: studentId, linkId });
  if (l.is_primary && others) throw unprocessable('Make another guardian primary before unlinking this one');
  await softDelete(ctx, 'student_guardians', linkId); await audit(ctx, 'unlink', 'student_guardian', linkId, null, { studentId, guardianId: l.guardian_id }); return { unlinked: true };
}

// =============== admissions ===============
const AC = `a.id, a.application_no, a.full_name, a.gender, a.dob::text AS dob, a.mobile, a.email, a.institution, a.course, a.year_of_study, a.guardian_name, a.guardian_mobile, a.guardian_relation,
  a.hostel_id, h.name AS hostel_name, a.room_type_id, t.name AS room_type, a.expected_join_date::text AS expected_join_date, a.notes, a.status, a.decided_at, a.decision_note, a.student_id, a.created_at`;
const aFrom = `student_admissions a LEFT JOIN hostels h ON h.organization_id=a.organization_id AND h.id=a.hostel_id LEFT JOIN room_types t ON t.organization_id=a.organization_id AND t.id=a.room_type_id`;
const admissionRow = (ctx, id) => one(ctx, `SELECT ${AC} FROM ${aFrom} WHERE a.organization_id=:o AND a.id=:id AND a.deleted_at IS NULL`, { id });
async function mustAdmission(ctx, id) { const a = await admissionRow(ctx, id); if (!a) throw notFound('Application not found'); return a; }
async function listAdmissions(ctx, perms, q) {
  const ids = scopeOf(perms, 'student_admission.view'); const { limit, off, page: p } = page(q); const l = like(q.q);
  const where = `a.organization_id=:o AND a.deleted_at IS NULL AND (:ids::uuid[] IS NULL OR a.hostel_id = ANY(:ids::uuid[])) AND (:hostel::uuid IS NULL OR a.hostel_id=:hostel)
    AND (:status::text IS NULL OR a.status=:status) AND (:l::text IS NULL OR a.full_name ILIKE :l OR a.application_no ILIKE :l OR a.mobile ILIKE :l)`;
  const r = { ids, hostel: q.hostelId || null, status: ['submitted', 'approved', 'rejected', 'cancelled', 'admitted'].includes(q.status) ? q.status : null, l, limit, off };
  return { rows: await sel(ctx, `SELECT ${AC} FROM ${aFrom} WHERE ${where} ORDER BY a.created_at DESC LIMIT :limit OFFSET :off`, r), meta: { page: p, limit, total: await countOf(ctx, `SELECT count(*)::int n FROM student_admissions a WHERE ${where}`, r) } };
}
async function getAdmission(ctx, perms, id) { const a = await mustAdmission(ctx, id); needRow(perms, 'student_admission.view', a.hostel_id); return a; }
async function checkPreferences(ctx, d) {
  if (d.hostelId) await activeHostel(ctx, d.hostelId);
  if (d.roomTypeId && !(await one(ctx, 'SELECT id FROM room_types WHERE organization_id=:o AND id=:id AND deleted_at IS NULL', { id: d.roomTypeId }))) throw notFound('Room type not found');
}
async function createAdmission(ctx, perms, d) {
  needRow(perms, 'student_admission.add', d.hostelId || null); await checkPreferences(ctx, d);
  const applicationNo = await nextNo(ctx, 'admission', 'APP');
  const a = await one(ctx, `INSERT INTO student_admissions (organization_id, application_no, full_name, gender, dob, mobile, email, institution, course, year_of_study, guardian_name, guardian_mobile, guardian_relation, hostel_id, room_type_id, expected_join_date, notes, created_by)
    VALUES (:o,:applicationNo,:fullName,:gender,:dob,:mobile,:email,:institution,:course,:yearOfStudy,:guardianName,:guardianMobile,:guardianRelation,:hostelId,:roomTypeId,:expectedJoinDate,:notes,:u) RETURNING id`,
  { mobile: null, email: null, institution: null, course: null, yearOfStudy: null, guardianName: null, guardianMobile: null, guardianRelation: null, hostelId: null, roomTypeId: null, expectedJoinDate: null, notes: null, ...d, applicationNo, u: ctx.userId });
  await audit(ctx, 'create', 'admission', a.id, null, { applicationNo, fullName: d.fullName }); return admissionRow(ctx, a.id);
}
const FIELD_MAP = { fullName: 'full_name', gender: 'gender', dob: 'dob', mobile: 'mobile', email: 'email', institution: 'institution', course: 'course', yearOfStudy: 'year_of_study', guardianName: 'guardian_name', guardianMobile: 'guardian_mobile', guardianRelation: 'guardian_relation', hostelId: 'hostel_id', roomTypeId: 'room_type_id', expectedJoinDate: 'expected_join_date', notes: 'notes' };
async function updateAdmission(ctx, perms, id, d) {
  const a = await mustAdmission(ctx, id); needRow(perms, 'student_admission.edit', a.hostel_id);
  if (a.status !== 'submitted') throw unprocessable(`A ${a.status} application can no longer be edited`);
  if (d.hostelId !== undefined && d.hostelId !== a.hostel_id) needRow(perms, 'student_admission.edit', d.hostelId || null);
  await checkPreferences(ctx, d);
  const keys = Object.keys(clean(d)); if (!keys.length) throw unprocessable('Nothing to update');
  await run(ctx, `UPDATE student_admissions SET ${keys.map((k) => `${FIELD_MAP[k]}=:${k}`).join(', ')} WHERE organization_id=:o AND id=:id`, { id, ...clean(d) });
  await audit(ctx, 'update', 'admission', id, null, { changed: Object.keys(d) }); return admissionRow(ctx, id);
}
/** Workflow transitions are decided under a row lock so two reviewers can't both act on one application. */
async function transition(ctx, perms, id, key, from, to, { note, required } = {}) {
  const a = await mustAdmission(ctx, id); needRow(perms, key, a.hostel_id);
  await run(ctx, 'SELECT id FROM student_admissions WHERE organization_id=:o AND id=:id FOR UPDATE', { id });
  const cur = await one(ctx, 'SELECT status FROM student_admissions WHERE organization_id=:o AND id=:id', { id });
  if (!from.includes(cur.status)) throw unprocessable(`Application is ${cur.status}; cannot ${to === 'approved' ? 'approve' : to === 'rejected' ? 'reject' : 'cancel'} it`);
  if (required && !note) throw unprocessable('A reason is required');
  await run(ctx, 'UPDATE student_admissions SET status=:to, decided_by=:u, decided_at=now(), decision_note=:note WHERE organization_id=:o AND id=:id', { id, to, u: ctx.userId, note: note || null });
  await audit(ctx, to, 'admission', id, { status: cur.status }, { status: to, note }); return admissionRow(ctx, id);
}
const approveAdmission = (ctx, perms, id, d) => transition(ctx, perms, id, 'student_admission.approve', ['submitted'], 'approved', { note: d.note });
const rejectAdmission = (ctx, perms, id, d) => transition(ctx, perms, id, 'student_admission.reject', ['submitted', 'approved'], 'rejected', { note: d.reason, required: true });
const cancelAdmission = (ctx, perms, id, d) => transition(ctx, perms, id, 'student_admission.cancel', ['submitted', 'approved'], 'cancelled', { note: d.reason, required: true });
/** approved -> admitted: creates the student (and the guardian from the application) in one transaction. */
async function admit(ctx, perms, id, d = {}) {
  const a = await mustAdmission(ctx, id);
  const hostelId = d.hostelId ?? a.hostel_id ?? null;
  needRow(perms, 'student.add', hostelId); needRow(perms, 'student_admission.view', a.hostel_id);
  await run(ctx, 'SELECT id FROM student_admissions WHERE organization_id=:o AND id=:id FOR UPDATE', { id });
  const cur = await one(ctx, 'SELECT status FROM student_admissions WHERE organization_id=:o AND id=:id', { id });
  if (cur.status !== 'approved') throw unprocessable(`Only an approved application can be admitted (this one is ${cur.status})`);
  if (hostelId) await activeHostel(ctx, hostelId);
  const sid = await insertStudent(ctx, { fullName: a.full_name, gender: a.gender, dob: a.dob, mobile: a.mobile, email: a.email, institution: a.institution, course: a.course, yearOfStudy: a.year_of_study,
    hostelId, joinedOn: d.joinedOn || a.expected_join_date || null }, id);
  if (a.guardian_name && a.guardian_mobile) await linkGuardian(ctx, perms, sid, { guardian: { fullName: a.guardian_name, mobile: a.guardian_mobile }, relation: a.guardian_relation || 'guardian', isEmergency: true }, { skipAuth: true });
  await run(ctx, "UPDATE student_admissions SET status='admitted', student_id=:sid WHERE organization_id=:o AND id=:id", { id, sid });
  await audit(ctx, 'admit', 'admission', id, { status: 'approved' }, { status: 'admitted', studentId: sid });
  return { admission: await admissionRow(ctx, id), student: await studentRow(ctx, sid) };
}

// =============== documents ===============
const DC = `d.id, d.student_id, s.full_name AS student_name, s.admission_no, s.hostel_id, d.doc_type, d.status, d.verified_at, d.reject_reason, d.created_at, f.original_filename, f.format, f.bytes`;
const dFrom = `student_documents d JOIN students s ON s.organization_id=d.organization_id AND s.id=d.student_id JOIN file_assets f ON f.organization_id=d.organization_id AND f.id=d.file_id`;
const docRow = (ctx, id) => one(ctx, `SELECT ${DC} FROM ${dFrom} WHERE d.organization_id=:o AND d.id=:id AND d.deleted_at IS NULL AND s.deleted_at IS NULL`, { id });
async function mustDoc(ctx, id) { const d = await docRow(ctx, id); if (!d) throw notFound('Document not found'); return d; }
async function listDocuments(ctx, perms, q) {
  const ids = scopeOf(perms, 'student_document.view'); const { limit, off, page: p } = page(q);
  const where = `d.organization_id=:o AND d.deleted_at IS NULL AND s.deleted_at IS NULL AND (:ids::uuid[] IS NULL OR s.hostel_id = ANY(:ids::uuid[])) AND (:student::uuid IS NULL OR d.student_id=:student)
    AND (:status::text IS NULL OR d.status=:status) AND (:type::text IS NULL OR d.doc_type=:type)`;
  const r = { ids, student: q.studentId || null, status: ['pending', 'verified', 'rejected'].includes(q.status) ? q.status : null, type: q.docType || null, limit, off };
  return { rows: await sel(ctx, `SELECT ${DC} FROM ${dFrom} WHERE ${where} ORDER BY d.created_at DESC LIMIT :limit OFFSET :off`, r), meta: { page: p, limit, total: await countOf(ctx, `SELECT count(*)::int n FROM ${dFrom} WHERE ${where}`, r) } };
}
async function uploadSignature(ctx, perms, studentId) {
  const s = await mustStudent(ctx, studentId); needRow(perms, 'student_document.add', s.hostel_id); return files.signature(ctx, 'student_document');
}
async function addDocument(ctx, perms, d) {
  const s = await mustStudent(ctx, d.studentId); needRow(perms, 'student_document.add', s.hostel_id);
  const fileId = await files.register(ctx, 'student_document', d.upload);
  const row = await one(ctx, 'INSERT INTO student_documents (organization_id, student_id, doc_type, file_id, created_by) VALUES (:o,:sid,:type,:fid,:u) RETURNING id', { sid: d.studentId, type: d.docType, fid: fileId, u: ctx.userId });
  await audit(ctx, 'create', 'student_document', row.id, null, { studentId: d.studentId, docType: d.docType }); return docRow(ctx, row.id);
}
async function reviewDocument(ctx, perms, id, decision, reason) {
  const d = await mustDoc(ctx, id); needRow(perms, 'student_document.verify_documents', d.hostel_id);
  if (d.status !== 'pending') throw unprocessable(`Document is already ${d.status}`);
  if (decision === 'rejected' && !reason) throw unprocessable('A reason is required');
  await run(ctx, 'UPDATE student_documents SET status=:st, verified_by=:u, verified_at=now(), reject_reason=:r WHERE organization_id=:o AND id=:id', { id, st: decision, u: ctx.userId, r: decision === 'rejected' ? reason : null });
  await audit(ctx, decision === 'verified' ? 'verify' : 'reject', 'student_document', id, { status: 'pending' }, { status: decision, reason }); return docRow(ctx, id);
}
async function deleteDocument(ctx, perms, id) {
  const d = await mustDoc(ctx, id); needRow(perms, 'student_document.delete', d.hostel_id);
  if (d.status === 'verified') throw unprocessable('A verified document cannot be deleted');
  await softDelete(ctx, 'student_documents', id); await audit(ctx, 'delete', 'student_document', id); return { deleted: true };
}
/** Viewing a document is itself audited (it is personal data). */
async function documentLink(ctx, perms, id) {
  const d = await mustDoc(ctx, id); needRow(perms, 'student_document.view', d.hostel_id);
  const f = await one(ctx, 'SELECT file_id FROM student_documents WHERE organization_id=:o AND id=:id', { id });
  const link = await files.downloadLink(ctx, f.file_id);
  await audit(ctx, 'view_file', 'student_document', id, null, { studentId: d.student_id }); return link;
}
module.exports = { listStudents, getStudent, createStudent, updateStudent, setStatus, deleteStudent, listGuardians, getGuardian, createGuardian, updateGuardian, deleteGuardian,
  studentGuardians, linkGuardian, updateLink, unlinkGuardian, listAdmissions, getAdmission, createAdmission, updateAdmission, approveAdmission, rejectAdmission, cancelAdmission, admit,
  listDocuments, uploadSignature, addDocument, reviewDocument, deleteDocument, documentLink, conflict, sequelize };
