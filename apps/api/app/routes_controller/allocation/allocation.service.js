// Bed allocation (reserve → check-in → vacate / transfer) and security deposits. Sequelize models only.
// Invariants (also enforced by the database): one live allocation per bed and per student; bed.status mirrors the allocation
// (reserved|occupied); closed allocations never change; deposit ledger rows are append-only.
const { Op, fn, literal } = require('sequelize');
const {
  sequelize,
  Student,
  Bed,
  Room,
  RoomType,
  Hostel,
  BedAllocation,
  RoomTransfer,
  SecurityDeposit,
  DepositTransaction,
} = require('../../db/models');
const { D, str } = require('../billing/money');
const { financialYear } = require('../billing/periods');
const { notFound, unprocessable, forbidden, conflict } = require('../../../utils/lib/errors');
const { page, like, unique, audit, scopeOf, needHostel } = require('../../helpers/tenantSql');
const { nextSequence } = require('../../db/dbFunctions');
const { clean, inScope } = require('../../helpers/query');

const LIVE = ['reserved', 'active'];
const today = () => new Date().toISOString().slice(0, 10);
const t = (ctx) => ({ transaction: ctx.transaction });
const lockRow = (ctx) => ({ transaction: ctx.transaction, lock: ctx.transaction.LOCK.UPDATE });
/** Row access: a record with a hostel needs the right for that hostel; one without needs the org-wide right. */
const needRow = (perms, key, hostelId) => {
  if (hostelId) needHostel(perms, key, hostelId);
  else if (!perms.can(key))
    throw forbidden('Organization-wide permission is required for unassigned students');
};
const nextNo = async (ctx, scope, prefix) =>
  `${prefix}/${financialYear()}/${String(await nextSequence(ctx, scope, financialYear())).padStart(5, '0')}`;

// =============== allocations ===============
const ALLOC_INCLUDE = [
  {
    model: Student,
    as: 'student',
    attributes: ['fullName', 'admissionNo', 'gender'],
    paranoid: false,
  },
  { model: Bed, as: 'bed', attributes: ['bedNo'], paranoid: false },
  { model: Room, as: 'room', attributes: ['roomNo'], paranoid: false },
  { model: Hostel, as: 'hostel', attributes: ['name'], paranoid: false },
];
const allocDto = (a) => ({
  id: a.id,
  student_id: a.studentId,
  student_name: a.student?.fullName,
  admission_no: a.student?.admissionNo,
  student_gender: a.student?.gender,
  bed_id: a.bedId,
  bed_no: a.bed?.bedNo,
  room_id: a.roomId,
  room_no: a.room?.roomNo,
  hostel_id: a.hostelId,
  hostel_name: a.hostel?.name,
  status: a.status,
  start_date: a.startDate,
  end_date: a.endDate,
  check_in_at: a.checkInAt,
  check_out_at: a.checkOutAt,
  rent: a.rent,
  note: a.note,
  end_reason: a.endReason,
  transferred_from_id: a.transferredFromId,
  created_at: a.created_at,
});
const allocRow = async (ctx, id) => {
  const a = await BedAllocation.findOne({
    where: { id, organizationId: ctx.organizationId },
    include: ALLOC_INCLUDE,
    ...t(ctx),
  });
  return a && allocDto(a);
};
async function mustAlloc(ctx, id) {
  const a = await allocRow(ctx, id);
  if (!a) throw notFound('Allocation not found');
  return a;
}
const lockAlloc = async (ctx, id) =>
  BedAllocation.findOne({ where: { id, organizationId: ctx.organizationId }, ...lockRow(ctx) });

async function listAllocations(ctx, perms, q) {
  const { limit, off, page: p } = page(q);
  const l = like(q.q);
  const where = clean({
    organizationId: ctx.organizationId,
    hostelId: q.hostelId || undefined,
    studentId: q.studentId || undefined,
    roomId: q.roomId || undefined,
    status: ['reserved', 'active', 'ended', 'cancelled'].includes(q.status) ? q.status : undefined,
  });
  const ids = scopeOf(perms, 'allocation.view');
  if (ids)
    where.hostelId = q.hostelId
      ? { [Op.and]: [{ [Op.eq]: q.hostelId }, inScope(ids)] }
      : inScope(ids);
  const include = ALLOC_INCLUDE.map((i) =>
    i.as === 'student' && l
      ? {
          ...i,
          required: true,
          where: { [Op.or]: [{ fullName: { [Op.iLike]: l } }, { admissionNo: { [Op.iLike]: l } }] },
        }
      : i,
  );
  const { rows, count } = await BedAllocation.findAndCountAll({
    where,
    include,
    order: [['created_at', 'DESC']],
    limit,
    offset: off,
    ...t(ctx),
  });
  return { rows: rows.map(allocDto), meta: { page: p, limit, total: count } };
}
async function getAllocation(ctx, perms, id) {
  const a = await mustAlloc(ctx, id);
  needHostel(perms, 'allocation.view', a.hostel_id);
  return a;
}

/** Lock a bed and load everything needed to decide whether it can take a student. */
async function lockBed(ctx, bedId) {
  const b = await Bed.findOne({
    where: { id: bedId, organizationId: ctx.organizationId },
    include: [
      {
        model: Room,
        as: 'room',
        required: true,
        include: [{ model: RoomType, as: 'roomType', paranoid: false }],
      },
      { model: Hostel, as: 'hostel', required: true, paranoid: false },
    ],
    transaction: ctx.transaction,
    lock: { level: ctx.transaction.LOCK.UPDATE, of: Bed },
  });
  if (!b) throw notFound('Bed not found');
  return {
    id: b.id,
    bedNo: b.bedNo,
    status: b.status,
    roomId: b.roomId,
    hostelId: b.hostelId,
    roomNo: b.room.roomNo,
    roomStatus: b.room.status,
    hostelStatus: b.hostel.status,
    hostelType: b.hostel.type,
    baseRent: b.room.roomType?.baseRent ?? '0',
  };
}
const lockStudent = async (ctx, id) => {
  const s = await Student.findOne({
    where: { id, organizationId: ctx.organizationId },
    attributes: ['id', 'fullName', 'gender', 'status', 'hostelId'],
    ...lockRow(ctx),
  });
  if (!s) throw notFound('Student not found');
  return s;
};
function assertBedUsable(bed, student) {
  if (bed.hostelStatus !== 'active') throw unprocessable('The hostel is not active');
  if (bed.roomStatus !== 'available')
    throw unprocessable(`Room ${bed.roomNo} is ${bed.roomStatus}`);
  if (bed.status !== 'available')
    throw unprocessable(`Bed ${bed.bedNo} in room ${bed.roomNo} is ${bed.status}`);
  if (student) {
    if (student.status !== 'active')
      throw unprocessable(`Student is ${student.status}; only active students can be allocated`);
    const ok =
      bed.hostelType === 'coed' ||
      (bed.hostelType === 'boys' && student.gender === 'male') ||
      (bed.hostelType === 'girls' && student.gender === 'female');
    if (!ok)
      throw unprocessable(
        `This is a ${bed.hostelType === 'boys' ? "boys'" : "girls'"} hostel; the student's gender does not match`,
      );
  }
}
const setBed = (ctx, id, status) =>
  Bed.update({ status }, { where: { id, organizationId: ctx.organizationId }, ...t(ctx) });
async function insertAllocation(
  ctx,
  { student, bed, startDate, rent, note, transferredFrom = null },
) {
  const status = startDate > today() ? 'reserved' : 'active';
  const a = await unique(
    () =>
      BedAllocation.create(
        {
          organizationId: ctx.organizationId,
          studentId: student.id,
          bedId: bed.id,
          roomId: bed.roomId,
          hostelId: bed.hostelId,
          status,
          startDate,
          checkInAt: status === 'active' ? new Date() : null,
          rent: rent ?? str(bed.baseRent),
          note: note || null,
          transferredFromId: transferredFrom,
          createdBy: ctx.userId,
        },
        t(ctx),
      ),
    'This bed or student already has a live allocation',
  );
  await setBed(ctx, bed.id, status === 'active' ? 'occupied' : 'reserved');
  if (student.hostelId !== bed.hostelId)
    await Student.update(
      { hostelId: bed.hostelId },
      { where: { id: student.id, organizationId: ctx.organizationId }, ...t(ctx) },
    );
  return a.id;
}
/** Guard used by both allocate and transfer: the actor must hold the right where the student currently lives, too. */
function needStudentSide(perms, key, student, bed) {
  if (student.hostelId && student.hostelId !== bed.hostelId)
    needHostel(perms, key, student.hostelId);
}

async function allocate(ctx, perms, d) {
  const bed = await lockBed(ctx, d.bedId);
  needHostel(perms, 'allocation.allocate_bed', bed.hostelId);
  const student = await lockStudent(ctx, d.studentId);
  needStudentSide(perms, 'allocation.allocate_bed', student, bed);
  const live = await BedAllocation.findOne({
    where: { organizationId: ctx.organizationId, studentId: student.id, status: { [Op.in]: LIVE } },
    include: [{ model: Room, as: 'room', attributes: ['roomNo'], paranoid: false }],
    ...t(ctx),
  });
  if (live)
    throw conflict(
      `${student.fullName} already has a bed (room ${live.room.roomNo}). Use transfer to move them.`,
    );
  assertBedUsable(bed, student);
  const startDate = d.startDate || today();
  if (startDate > new Date(Date.now() + 365 * 86400000).toISOString().slice(0, 10))
    throw unprocessable('Start date is too far in the future');
  const id = await insertAllocation(ctx, { student, bed, startDate, rent: d.rent, note: d.note });
  await audit(ctx, 'allocate', 'allocation', id, null, {
    studentId: student.id,
    bedId: bed.id,
    startDate,
  });
  return allocRow(ctx, id);
}
async function checkIn(ctx, perms, id) {
  const a = await mustAlloc(ctx, id);
  needHostel(perms, 'allocation.allocate_bed', a.hostel_id);
  await lockBed(ctx, a.bed_id);
  const cur = await lockAlloc(ctx, id);
  if (cur.status !== 'reserved')
    throw unprocessable(
      `Allocation is ${cur.status}; only a reserved allocation can be checked in`,
    );
  if (cur.startDate > today()) throw unprocessable(`Check-in opens on ${cur.startDate}`);
  await cur.update({ status: 'active', checkInAt: new Date() }, t(ctx));
  await setBed(ctx, a.bed_id, 'occupied');
  await audit(ctx, 'check_in', 'allocation', id);
  return allocRow(ctx, id);
}
async function cancel(ctx, perms, id, { reason }) {
  const a = await mustAlloc(ctx, id);
  needHostel(perms, 'allocation.cancel', a.hostel_id);
  await lockBed(ctx, a.bed_id);
  const cur = await lockAlloc(ctx, id);
  if (cur.status !== 'reserved')
    throw unprocessable(
      `Allocation is ${cur.status}; only a reservation can be cancelled (vacate an active one)`,
    );
  await cur.update({ status: 'cancelled', endDate: cur.startDate, endReason: reason }, t(ctx));
  await setBed(ctx, a.bed_id, 'available');
  await audit(ctx, 'cancel', 'allocation', id, null, { reason });
  return allocRow(ctx, id);
}
async function vacate(ctx, perms, id, { reason, checkOutDate }) {
  const a = await mustAlloc(ctx, id);
  needHostel(perms, 'allocation.vacate_student', a.hostel_id);
  await lockBed(ctx, a.bed_id);
  const cur = await lockAlloc(ctx, id);
  if (cur.status !== 'active')
    throw unprocessable(`Allocation is ${cur.status}; only an active allocation can be vacated`);
  const out = checkOutDate || today();
  if (out < cur.startDate || out > today())
    throw unprocessable('Check-out date must be between the start date and today');
  await cur.update(
    { status: 'ended', endDate: out, checkOutAt: new Date(), endReason: reason },
    t(ctx),
  );
  await setBed(ctx, a.bed_id, 'available');
  await audit(ctx, 'vacate', 'allocation', id, null, { reason, out });
  return {
    ...(await allocRow(ctx, id)),
    depositHeld: await studentDepositBalance(ctx, a.student_id),
  }; // a reminder for the front desk: money to settle
}
async function transfer(ctx, perms, id, { bedId, reason }) {
  const a = await mustAlloc(ctx, id);
  needHostel(perms, 'allocation.transfer_student', a.hostel_id);
  if (bedId === a.bed_id) throw unprocessable('The student is already in this bed');
  const [first, second] = [a.bed_id, bedId].sort();
  await lockBed(ctx, first);
  await lockBed(ctx, second); // fixed lock order: no deadlocks between opposite transfers
  const to = await lockBed(ctx, bedId);
  needHostel(perms, 'allocation.transfer_student', to.hostelId);
  const cur = await lockAlloc(ctx, id);
  if (cur.status !== 'active')
    throw unprocessable(
      `Allocation is ${cur.status}; only an active allocation can be transferred`,
    );
  const student = await lockStudent(ctx, cur.studentId);
  assertBedUsable(to, student);
  await cur.update(
    {
      status: 'ended',
      endDate: today(),
      checkOutAt: new Date(),
      endReason: `Transferred: ${reason}`.slice(0, 300),
    },
    t(ctx),
  );
  await setBed(ctx, a.bed_id, 'available');
  const nid = await insertAllocation(ctx, {
    student,
    bed: to,
    startDate: today(),
    rent: undefined,
    note: null,
    transferredFrom: id,
  });
  await RoomTransfer.create(
    {
      organizationId: ctx.organizationId,
      studentId: student.id,
      fromAllocationId: id,
      toAllocationId: nid,
      fromBedId: a.bed_id,
      toBedId: bedId,
      reason,
      actorUserId: ctx.userId,
    },
    t(ctx),
  );
  await audit(ctx, 'transfer', 'allocation', nid, null, { from: a.bed_id, to: bedId, reason });
  return allocRow(ctx, nid);
}
async function updateAllocation(ctx, perms, id, d) {
  const a = await mustAlloc(ctx, id);
  needHostel(perms, 'allocation.edit', a.hostel_id);
  if (!LIVE.includes(a.status))
    throw unprocessable(`A ${a.status} allocation can no longer be edited`);
  await BedAllocation.update(
    { rent: d.rent ?? a.rent, note: d.note === undefined ? a.note : d.note },
    { where: { id, organizationId: ctx.organizationId }, ...t(ctx) },
  );
  await audit(ctx, 'update', 'allocation', id, { rent: a.rent }, { rent: d.rent });
  return allocRow(ctx, id);
}
async function listTransfers(ctx, perms, q) {
  const ids = scopeOf(perms, 'allocation.view');
  const { limit, off, page: p } = page(q);
  const bedInc = (as, scoped) => ({
    model: Bed,
    as,
    required: true,
    paranoid: false,
    attributes: ['bedNo', 'hostelId'],
    ...(scoped && ids ? { where: { hostelId: inScope(ids) } } : {}),
    include: [{ model: Room, as: 'room', attributes: ['roomNo'], paranoid: false }],
  });
  const { rows, count } = await RoomTransfer.findAndCountAll({
    where: clean({ organizationId: ctx.organizationId, studentId: q.studentId || undefined }),
    include: [
      { model: Student, as: 'student', attributes: ['fullName'], paranoid: false },
      bedInc('fromBed', true),
      bedInc('toBed', false),
    ],
    order: [['created_at', 'DESC']],
    limit,
    offset: off,
    ...t(ctx),
  });
  return {
    rows: rows.map((r) => ({
      id: r.id,
      student_id: r.studentId,
      student_name: r.student?.fullName,
      from_room: r.fromBed.room.roomNo,
      from_bed: r.fromBed.bedNo,
      to_room: r.toBed.room.roomNo,
      to_bed: r.toBed.bedNo,
      reason: r.reason,
      created_at: r.created_at,
    })),
    meta: { page: p, limit, total: count },
  };
}

// =============== security deposits ===============
const NET = literal(
  'COALESCE(SUM(CASE "kind" WHEN \'collect\' THEN "amount" ELSE -"amount" END), 0)',
);
const IN = literal('COALESCE(SUM(CASE WHEN "kind" = \'collect\' THEN "amount" ELSE 0 END), 0)');
/** Balance is never stored: it is the ledger sum. */
async function balances(ctx, depositIds) {
  if (!depositIds.length) return new Map();
  const rows = await DepositTransaction.findAll({
    attributes: ['depositId', [NET, 'balance'], [IN, 'collected']],
    where: { organizationId: ctx.organizationId, depositId: { [Op.in]: depositIds } },
    group: ['deposit_id'],
    raw: true,
    ...t(ctx),
  });
  return new Map(
    rows.map((r) => [r.depositId, { balance: str(r.balance), collected: str(r.collected) }]),
  );
}
async function studentDepositBalance(ctx, studentId) {
  const deps = await SecurityDeposit.findAll({
    attributes: ['id'],
    where: { organizationId: ctx.organizationId, studentId },
    ...t(ctx),
  });
  const m = await balances(
    ctx,
    deps.map((d) => d.id),
  );
  return str([...m.values()].reduce((s, v) => s.plus(v.balance), D(0)));
}
const depDto = (d, b) => ({
  id: d.id,
  student_id: d.studentId,
  student_name: d.student?.fullName,
  admission_no: d.student?.admissionNo,
  hostel_id: d.student?.hostelId ?? null,
  allocation_id: d.allocationId,
  created_at: d.created_at,
  balance: b?.balance ?? '0.00',
  collected: b?.collected ?? '0.00',
});
const DEP_STUDENT = {
  model: Student,
  as: 'student',
  attributes: ['fullName', 'admissionNo', 'hostelId'],
  required: true,
};
async function depRow(ctx, id) {
  const d = await SecurityDeposit.findOne({
    where: { id, organizationId: ctx.organizationId },
    include: [DEP_STUDENT],
    ...t(ctx),
  });
  return d && depDto(d, (await balances(ctx, [d.id])).get(d.id));
}
async function mustDep(ctx, id) {
  const d = await depRow(ctx, id);
  if (!d) throw notFound('Deposit not found');
  return d;
}
async function listDeposits(ctx, perms, q) {
  const ids = scopeOf(perms, 'deposit.view');
  const { limit, off, page: p } = page(q);
  const l = like(q.q);
  const where = clean({ organizationId: ctx.organizationId, studentId: q.studentId || undefined });
  if (q.held === 'true') {
    const held = await DepositTransaction.findAll({
      attributes: ['depositId'],
      where: { organizationId: ctx.organizationId },
      group: ['deposit_id'],
      having: literal(
        'COALESCE(SUM(CASE "kind" WHEN \'collect\' THEN "amount" ELSE -"amount" END), 0) > 0',
      ),
      raw: true,
      ...t(ctx),
    });
    where.id = { [Op.in]: held.map((h) => h.depositId) };
  }
  const studentWhere = {
    ...(ids ? { hostelId: inScope(ids) } : {}),
    ...(l
      ? { [Op.or]: [{ fullName: { [Op.iLike]: l } }, { admissionNo: { [Op.iLike]: l } }] }
      : {}),
  };
  const include = [
    { ...DEP_STUDENT, ...(Reflect.ownKeys(studentWhere).length ? { where: studentWhere } : {}) },
  ];
  const { rows, count } = await SecurityDeposit.findAndCountAll({
    where,
    include,
    order: [['created_at', 'DESC']],
    limit,
    offset: off,
    ...t(ctx),
  });
  const b = await balances(
    ctx,
    rows.map((r) => r.id),
  );
  return { rows: rows.map((r) => depDto(r, b.get(r.id))), meta: { page: p, limit, total: count } };
}
async function getDeposit(ctx, perms, id) {
  const d = await mustDep(ctx, id);
  needRow(perms, 'deposit.view', d.hostel_id);
  const entries = await DepositTransaction.findAll({
    where: { organizationId: ctx.organizationId, depositId: id },
    order: [
      ['created_at', 'ASC'],
      ['id', 'ASC'],
    ],
    ...t(ctx),
  });
  d.entries = entries.map((e) => ({
    id: e.id,
    kind: e.kind,
    amount: e.amount,
    receipt_no: e.receiptNo,
    mode: e.mode,
    reference: e.reference,
    note: e.note,
    created_at: e.created_at,
  }));
  return d;
}
async function entry(ctx, depositId, kind, d) {
  const receipt = await nextNo(ctx, 'deposit_receipt', 'DEP');
  await DepositTransaction.create(
    {
      organizationId: ctx.organizationId,
      depositId,
      kind,
      amount: d.amount,
      receiptNo: receipt,
      mode: d.mode || null,
      reference: d.reference || null,
      note: d.note || null,
      actorUserId: ctx.userId,
    },
    t(ctx),
  );
  return receipt;
}
/** Money in. One deposit account per student; the account row is locked so concurrent collections serialize. */
async function collect(ctx, perms, d) {
  const s = await Student.findOne({
    where: { id: d.studentId, organizationId: ctx.organizationId },
    attributes: ['id', 'hostelId', 'status'],
    ...t(ctx),
  });
  if (!s) throw notFound('Student not found');
  needRow(perms, 'deposit.add', s.hostelId);
  let dep = await SecurityDeposit.findOne({
    where: { organizationId: ctx.organizationId, studentId: s.id },
    order: [['created_at', 'DESC']],
    ...lockRow(ctx),
  });
  if (!dep) {
    const live = await BedAllocation.findOne({
      where: { organizationId: ctx.organizationId, studentId: s.id, status: { [Op.in]: LIVE } },
      attributes: ['id'],
      ...t(ctx),
    });
    dep = await SecurityDeposit.create(
      {
        organizationId: ctx.organizationId,
        studentId: s.id,
        allocationId: live?.id || null,
        createdBy: ctx.userId,
      },
      t(ctx),
    );
  }
  const receipt = await entry(ctx, dep.id, 'collect', d);
  await audit(ctx, 'collect', 'deposit', dep.id, null, {
    studentId: s.id,
    amount: d.amount,
    receipt,
    mode: d.mode,
  });
  return { ...(await getDeposit(ctx, perms, dep.id)), receiptNo: receipt };
}
async function settle(ctx, perms, id, kind, d) {
  const dep = await mustDep(ctx, id);
  needRow(perms, kind === 'refund' ? 'deposit.refund_payment' : 'deposit.edit', dep.hostel_id);
  await SecurityDeposit.findOne({
    where: { id, organizationId: ctx.organizationId },
    attributes: ['id'],
    ...lockRow(ctx),
  }); // serialize with other refunds/collections
  const balance = D((await depRow(ctx, id)).balance);
  if (D(d.amount).gt(balance))
    throw unprocessable(`Amount exceeds the deposit balance (${str(balance)})`);
  if (
    kind === 'refund' &&
    (await BedAllocation.count({
      where: {
        organizationId: ctx.organizationId,
        studentId: dep.student_id,
        status: { [Op.in]: LIVE },
      },
      ...t(ctx),
    }))
  )
    throw unprocessable('The student still has a live allocation; vacate first');
  const receipt = await entry(ctx, id, kind, d);
  await audit(
    ctx,
    kind,
    'deposit',
    id,
    { balance: str(balance) },
    { amount: d.amount, receipt, mode: d.mode },
  );
  return { ...(await getDeposit(ctx, perms, id)), receiptNo: receipt };
}
const refund = (ctx, perms, id, d) => settle(ctx, perms, id, 'refund', d);
const forfeit = (ctx, perms, id, d) =>
  settle(ctx, perms, id, 'forfeit', { amount: d.amount, note: d.reason });

module.exports = {
  listAllocations,
  getAllocation,
  allocate,
  checkIn,
  cancel,
  vacate,
  transfer,
  updateAllocation,
  listTransfers,
  listDeposits,
  getDeposit,
  collect,
  refund,
  forfeit,
};
