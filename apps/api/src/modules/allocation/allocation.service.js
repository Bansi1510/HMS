// Phase 10: bed allocation (reserve → check-in → vacate / transfer) and security deposits.
// Invariants (also enforced by the database): one live allocation per bed and per student; bed.status mirrors the allocation
// (reserved|occupied); closed allocations never change; deposit ledger rows are append-only.
const { D, str } = require('../billing/money');
const { financialYear } = require('../billing/periods');
const { notFound, unprocessable, forbidden, conflict } = require('../../utils/errors');
const { sel, run, one, countOf, page, like, unique, audit, scopeOf, needHostel } = require('../common/tenantSql');

const today = () => new Date().toISOString().slice(0, 10);
const LIVE = "('reserved','active')";
/** Row access: a record with a hostel needs the right for that hostel; one without needs the org-wide right. */
const needRow = (perms, key, hostelId) => { if (hostelId) needHostel(perms, key, hostelId); else if (!perms.can(key)) throw forbidden('Organization-wide permission is required for unassigned students'); };
const nextNo = async (ctx, scope, prefix) => { const { n } = await one(ctx, 'SELECT next_sequence(:o::uuid, :scope, :fy) AS n', { scope, fy: financialYear() }); return `${prefix}/${financialYear()}/${String(n).padStart(5, '0')}`; };

// =============== allocations ===============
const AC = `a.id, a.student_id, s.full_name AS student_name, s.admission_no, s.gender AS student_gender, a.bed_id, b.bed_no, a.room_id, r.room_no, a.hostel_id, h.name AS hostel_name,
  a.status, a.start_date::text AS start_date, a.end_date::text AS end_date, a.check_in_at, a.check_out_at, a.rent, a.note, a.end_reason, a.transferred_from_id, a.created_at`;
const aFrom = `bed_allocations a JOIN students s ON s.organization_id=a.organization_id AND s.id=a.student_id JOIN beds b ON b.organization_id=a.organization_id AND b.id=a.bed_id
  JOIN rooms r ON r.organization_id=a.organization_id AND r.id=a.room_id JOIN hostels h ON h.organization_id=a.organization_id AND h.id=a.hostel_id`;
const allocRow = (ctx, id) => one(ctx, `SELECT ${AC} FROM ${aFrom} WHERE a.organization_id=:o AND a.id=:id`, { id });
async function mustAlloc(ctx, id) { const a = await allocRow(ctx, id); if (!a) throw notFound('Allocation not found'); return a; }

async function listAllocations(ctx, perms, q) {
  const ids = scopeOf(perms, 'allocation.view'); const { limit, off, page: p } = page(q); const l = like(q.q);
  const where = `a.organization_id=:o AND (:ids::uuid[] IS NULL OR a.hostel_id = ANY(:ids::uuid[])) AND (:hostel::uuid IS NULL OR a.hostel_id=:hostel) AND (:student::uuid IS NULL OR a.student_id=:student)
    AND (:room::uuid IS NULL OR a.room_id=:room) AND (:status::text IS NULL OR a.status=:status) AND (:l::text IS NULL OR s.full_name ILIKE :l OR s.admission_no ILIKE :l)`;
  const r = { ids, hostel: q.hostelId || null, student: q.studentId || null, room: q.roomId || null, status: ['reserved', 'active', 'ended', 'cancelled'].includes(q.status) ? q.status : null, l, limit, off };
  return { rows: await sel(ctx, `SELECT ${AC} FROM ${aFrom} WHERE ${where} ORDER BY a.created_at DESC LIMIT :limit OFFSET :off`, r),
    meta: { page: p, limit, total: await countOf(ctx, `SELECT count(*)::int n FROM ${aFrom} WHERE ${where}`, r) } };
}
async function getAllocation(ctx, perms, id) { const a = await mustAlloc(ctx, id); needHostel(perms, 'allocation.view', a.hostel_id); return a; }

/** Lock a bed and load everything needed to decide whether it can take a student. */
async function lockBed(ctx, bedId) {
  const b = await one(ctx, `SELECT b.id, b.bed_no, b.status, b.room_id, b.hostel_id, r.room_no, r.status AS room_status, h.status AS hostel_status, h.type AS hostel_type, t.base_rent
    FROM beds b JOIN rooms r ON r.organization_id=b.organization_id AND r.id=b.room_id JOIN hostels h ON h.organization_id=b.organization_id AND h.id=b.hostel_id
    JOIN room_types t ON t.organization_id=r.organization_id AND t.id=r.room_type_id WHERE b.organization_id=:o AND b.id=:id AND b.deleted_at IS NULL AND r.deleted_at IS NULL FOR UPDATE OF b`, { id: bedId });
  if (!b) throw notFound('Bed not found'); return b;
}
const lockStudent = async (ctx, id) => {
  const s = await one(ctx, 'SELECT id, full_name, gender, status, hostel_id FROM students WHERE organization_id=:o AND id=:id AND deleted_at IS NULL FOR UPDATE', { id });
  if (!s) throw notFound('Student not found'); return s;
};
function assertBedUsable(bed, student) {
  if (bed.hostel_status !== 'active') throw unprocessable('The hostel is not active');
  if (bed.room_status !== 'available') throw unprocessable(`Room ${bed.room_no} is ${bed.room_status}`);
  if (bed.status !== 'available') throw unprocessable(`Bed ${bed.bed_no} in room ${bed.room_no} is ${bed.status}`);
  if (student) {
    if (student.status !== 'active') throw unprocessable(`Student is ${student.status}; only active students can be allocated`);
    const ok = bed.hostel_type === 'coed' || (bed.hostel_type === 'boys' && student.gender === 'male') || (bed.hostel_type === 'girls' && student.gender === 'female');
    if (!ok) throw unprocessable(`This is a ${bed.hostel_type === 'boys' ? "boys'" : "girls'"} hostel; the student's gender does not match`);
  }
}
const setBed = (ctx, id, status) => run(ctx, 'UPDATE beds SET status=:status WHERE organization_id=:o AND id=:id', { id, status });
async function insertAllocation(ctx, { student, bed, startDate, rent, note, transferredFrom = null }) {
  const status = startDate > today() ? 'reserved' : 'active';
  const a = await unique(() => one(ctx, `INSERT INTO bed_allocations (organization_id, student_id, bed_id, room_id, hostel_id, status, start_date, check_in_at, rent, note, transferred_from_id, created_by)
    VALUES (:o,:sid,:bid,:rid,:hid,:status,:start,CASE WHEN :status = 'active' THEN now() END,:rent,:note,:from,:u) RETURNING id`,
  { sid: student.id, bid: bed.id, rid: bed.room_id, hid: bed.hostel_id, status, start: startDate, rent: rent ?? str(bed.base_rent), note: note || null, from: transferredFrom, u: ctx.userId }), 'This bed or student already has a live allocation');
  await setBed(ctx, bed.id, status === 'active' ? 'occupied' : 'reserved');
  if (student.hostel_id !== bed.hostel_id) await run(ctx, 'UPDATE students SET hostel_id=:h WHERE organization_id=:o AND id=:id', { h: bed.hostel_id, id: student.id });
  return a.id;
}
/** Guard used by both allocate and transfer: the actor must hold the right where the student currently lives, too. */
function needStudentSide(perms, key, student, bed) { if (student.hostel_id && student.hostel_id !== bed.hostel_id) needHostel(perms, key, student.hostel_id); }

async function allocate(ctx, perms, d) {
  const bed = await lockBed(ctx, d.bedId); needHostel(perms, 'allocation.allocate_bed', bed.hostel_id);
  const student = await lockStudent(ctx, d.studentId); needStudentSide(perms, 'allocation.allocate_bed', student, bed);
  const live = await one(ctx, `SELECT r.room_no FROM bed_allocations a JOIN rooms r ON r.organization_id=a.organization_id AND r.id=a.room_id WHERE a.organization_id=:o AND a.student_id=:id AND a.status IN ${LIVE}`, { id: student.id });
  if (live) throw conflict(`${student.full_name} already has a bed (room ${live.room_no}). Use transfer to move them.`);
  assertBedUsable(bed, student);
  const startDate = d.startDate || today();
  if (startDate > new Date(Date.now() + 365 * 86400000).toISOString().slice(0, 10)) throw unprocessable('Start date is too far in the future');
  const id = await insertAllocation(ctx, { student, bed, startDate, rent: d.rent, note: d.note });
  await audit(ctx, 'allocate', 'allocation', id, null, { studentId: student.id, bedId: bed.id, startDate });
  return allocRow(ctx, id);
}
async function checkIn(ctx, perms, id) {
  const a = await mustAlloc(ctx, id); needHostel(perms, 'allocation.allocate_bed', a.hostel_id);
  await lockBed(ctx, a.bed_id);
  const cur = await one(ctx, 'SELECT status, start_date::text AS start_date FROM bed_allocations WHERE organization_id=:o AND id=:id FOR UPDATE', { id });
  if (cur.status !== 'reserved') throw unprocessable(`Allocation is ${cur.status}; only a reserved allocation can be checked in`);
  if (cur.start_date > today()) throw unprocessable(`Check-in opens on ${cur.start_date}`);
  await run(ctx, "UPDATE bed_allocations SET status='active', check_in_at=now() WHERE organization_id=:o AND id=:id", { id }); await setBed(ctx, a.bed_id, 'occupied');
  await audit(ctx, 'check_in', 'allocation', id); return allocRow(ctx, id);
}
async function cancel(ctx, perms, id, { reason }) {
  const a = await mustAlloc(ctx, id); needHostel(perms, 'allocation.cancel', a.hostel_id); await lockBed(ctx, a.bed_id);
  const cur = await one(ctx, 'SELECT status FROM bed_allocations WHERE organization_id=:o AND id=:id FOR UPDATE', { id });
  if (cur.status !== 'reserved') throw unprocessable(`Allocation is ${cur.status}; only a reservation can be cancelled (vacate an active one)`);
  await run(ctx, "UPDATE bed_allocations SET status='cancelled', end_date=start_date, end_reason=:reason WHERE organization_id=:o AND id=:id", { id, reason }); await setBed(ctx, a.bed_id, 'available');
  await audit(ctx, 'cancel', 'allocation', id, null, { reason }); return allocRow(ctx, id);
}
async function vacate(ctx, perms, id, { reason, checkOutDate }) {
  const a = await mustAlloc(ctx, id); needHostel(perms, 'allocation.vacate_student', a.hostel_id); await lockBed(ctx, a.bed_id);
  const cur = await one(ctx, 'SELECT status, start_date::text AS start_date FROM bed_allocations WHERE organization_id=:o AND id=:id FOR UPDATE', { id });
  if (cur.status !== 'active') throw unprocessable(`Allocation is ${cur.status}; only an active allocation can be vacated`);
  const out = checkOutDate || today();
  if (out < cur.start_date || out > today()) throw unprocessable('Check-out date must be between the start date and today');
  await run(ctx, "UPDATE bed_allocations SET status='ended', end_date=:out, check_out_at=now(), end_reason=:reason WHERE organization_id=:o AND id=:id", { id, out, reason }); await setBed(ctx, a.bed_id, 'available');
  await audit(ctx, 'vacate', 'allocation', id, null, { reason, out });
  const dep = await one(ctx, `SELECT COALESCE(SUM(CASE t.kind WHEN 'collect' THEN t.amount ELSE -t.amount END),0)::text AS balance FROM security_deposits d JOIN deposit_transactions t ON t.organization_id=d.organization_id AND t.deposit_id=d.id WHERE d.organization_id=:o AND d.student_id=:sid`, { sid: a.student_id });
  return { ...(await allocRow(ctx, id)), depositHeld: str(dep.balance) }; // a reminder for the front desk: money to settle
}
async function transfer(ctx, perms, id, { bedId, reason }) {
  const a = await mustAlloc(ctx, id); needHostel(perms, 'allocation.transfer_student', a.hostel_id);
  if (bedId === a.bed_id) throw unprocessable('The student is already in this bed');
  const [first, second] = [a.bed_id, bedId].sort(); await lockBed(ctx, first); await lockBed(ctx, second); // fixed lock order: no deadlocks between opposite transfers
  const to = await lockBed(ctx, bedId); needHostel(perms, 'allocation.transfer_student', to.hostel_id);
  const cur = await one(ctx, 'SELECT status, student_id FROM bed_allocations WHERE organization_id=:o AND id=:id FOR UPDATE', { id });
  if (cur.status !== 'active') throw unprocessable(`Allocation is ${cur.status}; only an active allocation can be transferred`);
  const student = await lockStudent(ctx, cur.student_id); assertBedUsable(to, student);
  await run(ctx, "UPDATE bed_allocations SET status='ended', end_date=:d, check_out_at=now(), end_reason=:r WHERE organization_id=:o AND id=:id", { id, d: today(), r: `Transferred: ${reason}`.slice(0, 300) }); await setBed(ctx, a.bed_id, 'available');
  const nid = await insertAllocation(ctx, { student, bed: to, startDate: today(), rent: undefined, note: null, transferredFrom: id });
  await run(ctx, 'INSERT INTO room_transfers (organization_id, student_id, from_allocation_id, to_allocation_id, from_bed_id, to_bed_id, reason, actor_user_id) VALUES (:o,:sid,:f,:t,:fb,:tb,:reason,:u)',
    { sid: student.id, f: id, t: nid, fb: a.bed_id, tb: bedId, reason, u: ctx.userId });
  await audit(ctx, 'transfer', 'allocation', nid, null, { from: a.bed_id, to: bedId, reason });
  return allocRow(ctx, nid);
}
async function updateAllocation(ctx, perms, id, d) {
  const a = await mustAlloc(ctx, id); needHostel(perms, 'allocation.edit', a.hostel_id);
  if (!['reserved', 'active'].includes(a.status)) throw unprocessable(`A ${a.status} allocation can no longer be edited`);
  await run(ctx, 'UPDATE bed_allocations SET rent=:rent, note=:note WHERE organization_id=:o AND id=:id', { id, rent: d.rent ?? a.rent, note: d.note === undefined ? a.note : d.note });
  await audit(ctx, 'update', 'allocation', id, { rent: a.rent }, { rent: d.rent }); return allocRow(ctx, id);
}
async function listTransfers(ctx, perms, q) {
  const ids = scopeOf(perms, 'allocation.view'); const { limit, off, page: p } = page(q);
  const where = `t.organization_id=:o AND (:ids::uuid[] IS NULL OR fb.hostel_id = ANY(:ids::uuid[])) AND (:student::uuid IS NULL OR t.student_id=:student)`;
  const from = `room_transfers t JOIN students s ON s.organization_id=t.organization_id AND s.id=t.student_id JOIN beds fb ON fb.organization_id=t.organization_id AND fb.id=t.from_bed_id JOIN rooms fr ON fr.organization_id=fb.organization_id AND fr.id=fb.room_id
    JOIN beds tb ON tb.organization_id=t.organization_id AND tb.id=t.to_bed_id JOIN rooms tr ON tr.organization_id=tb.organization_id AND tr.id=tb.room_id`;
  const r = { ids, student: q.studentId || null, limit, off };
  return { rows: await sel(ctx, `SELECT t.id, t.student_id, s.full_name AS student_name, fr.room_no AS from_room, fb.bed_no AS from_bed, tr.room_no AS to_room, tb.bed_no AS to_bed, t.reason, t.created_at FROM ${from} WHERE ${where} ORDER BY t.created_at DESC LIMIT :limit OFFSET :off`, r),
    meta: { page: p, limit, total: await countOf(ctx, `SELECT count(*)::int n FROM ${from} WHERE ${where}`, r) } };
}

// =============== security deposits ===============
const bal = "COALESCE((SELECT SUM(CASE t.kind WHEN 'collect' THEN t.amount ELSE -t.amount END) FROM deposit_transactions t WHERE t.organization_id=d.organization_id AND t.deposit_id=d.id),0)";
const DC = `d.id, d.student_id, s.full_name AS student_name, s.admission_no, s.hostel_id, d.allocation_id, d.created_at, ${bal}::text AS balance,
  COALESCE((SELECT SUM(t.amount) FROM deposit_transactions t WHERE t.organization_id=d.organization_id AND t.deposit_id=d.id AND t.kind='collect'),0)::text AS collected`;
const dFrom = 'security_deposits d JOIN students s ON s.organization_id=d.organization_id AND s.id=d.student_id';
const depRow = (ctx, id) => one(ctx, `SELECT ${DC} FROM ${dFrom} WHERE d.organization_id=:o AND d.id=:id AND s.deleted_at IS NULL`, { id });
async function mustDep(ctx, id) { const d = await depRow(ctx, id); if (!d) throw notFound('Deposit not found'); return d; }
async function listDeposits(ctx, perms, q) {
  const ids = scopeOf(perms, 'deposit.view'); const { limit, off, page: p } = page(q); const l = like(q.q);
  const where = `d.organization_id=:o AND s.deleted_at IS NULL AND (:ids::uuid[] IS NULL OR s.hostel_id = ANY(:ids::uuid[])) AND (:student::uuid IS NULL OR d.student_id=:student) AND (:l::text IS NULL OR s.full_name ILIKE :l OR s.admission_no ILIKE :l)
    AND (NOT :held::boolean OR ${bal} > 0)`;
  const r = { ids, student: q.studentId || null, l, held: q.held === 'true', limit, off };
  return { rows: await sel(ctx, `SELECT ${DC} FROM ${dFrom} WHERE ${where} ORDER BY d.created_at DESC LIMIT :limit OFFSET :off`, r), meta: { page: p, limit, total: await countOf(ctx, `SELECT count(*)::int n FROM ${dFrom} WHERE ${where}`, r) } };
}
async function getDeposit(ctx, perms, id) {
  const d = await mustDep(ctx, id); needRow(perms, 'deposit.view', d.hostel_id);
  d.entries = await sel(ctx, 'SELECT id, kind, amount::text AS amount, receipt_no, mode, reference, note, created_at FROM deposit_transactions WHERE organization_id=:o AND deposit_id=:id ORDER BY created_at, id', { id }); return d;
}
async function entry(ctx, depositId, kind, d) {
  const receipt = await nextNo(ctx, 'deposit_receipt', 'DEP');
  await run(ctx, 'INSERT INTO deposit_transactions (organization_id, deposit_id, kind, amount, receipt_no, mode, reference, note, actor_user_id) VALUES (:o,:dep,:kind,:amount,:receipt,:mode,:reference,:note,:u)',
    { dep: depositId, kind, amount: d.amount, receipt, mode: d.mode || null, reference: d.reference || null, note: d.note || null, u: ctx.userId });
  return receipt;
}
/** Money in. One deposit account per student; the account row is locked so concurrent collections serialize. */
async function collect(ctx, perms, d) {
  const s = await one(ctx, 'SELECT id, hostel_id, status FROM students WHERE organization_id=:o AND id=:id AND deleted_at IS NULL', { id: d.studentId }); if (!s) throw notFound('Student not found');
  needRow(perms, 'deposit.add', s.hostel_id);
  let dep = await one(ctx, 'SELECT id FROM security_deposits WHERE organization_id=:o AND student_id=:id ORDER BY created_at DESC LIMIT 1 FOR UPDATE', { id: s.id });
  if (!dep) {
    const live = await one(ctx, `SELECT id FROM bed_allocations WHERE organization_id=:o AND student_id=:id AND status IN ${LIVE}`, { id: s.id });
    dep = await one(ctx, 'INSERT INTO security_deposits (organization_id, student_id, allocation_id, created_by) VALUES (:o,:sid,:aid,:u) RETURNING id', { sid: s.id, aid: live?.id || null, u: ctx.userId });
  }
  const receipt = await entry(ctx, dep.id, 'collect', d);
  await audit(ctx, 'collect', 'deposit', dep.id, null, { studentId: s.id, amount: d.amount, receipt, mode: d.mode });
  return { ...(await getDeposit(ctx, perms, dep.id)), receiptNo: receipt };
}
async function settle(ctx, perms, id, kind, d) {
  const dep = await mustDep(ctx, id); needRow(perms, kind === 'refund' ? 'deposit.refund_payment' : 'deposit.edit', dep.hostel_id);
  await run(ctx, 'SELECT id FROM security_deposits WHERE organization_id=:o AND id=:id FOR UPDATE', { id }); // serialize with other refunds/collections
  const balance = D((await depRow(ctx, id)).balance);
  if (D(d.amount).gt(balance)) throw unprocessable(`Amount exceeds the deposit balance (${str(balance)})`);
  if (kind === 'refund' && await countOf(ctx, `SELECT count(*)::int n FROM bed_allocations WHERE organization_id=:o AND student_id=:sid AND status IN ${LIVE}`, { sid: dep.student_id })) throw unprocessable('The student still has a live allocation; vacate first');
  const receipt = await entry(ctx, id, kind, d);
  await audit(ctx, kind, 'deposit', id, { balance: str(balance) }, { amount: d.amount, receipt, mode: d.mode });
  return { ...(await getDeposit(ctx, perms, id)), receiptNo: receipt };
}
const refund = (ctx, perms, id, d) => settle(ctx, perms, id, 'refund', d);
const forfeit = (ctx, perms, id, d) => settle(ctx, perms, id, 'forfeit', { amount: d.amount, note: d.reason });

module.exports = { listAllocations, getAllocation, allocate, checkIn, cancel, vacate, transfer, updateAllocation, listTransfers, listDeposits, getDeposit, collect, refund, forfeit };
