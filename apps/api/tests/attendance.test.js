const request = require('supertest');
const { createApp } = require('../app/app');
const { sequelize } = require('../app/db/models');
const { withTenant } = require('../app/db/tenant');
const { createOrg, addUser, cleanup } = require('./fixtures');

const app = createApp();
const T = (m, p, H, body) => {
  const r = request(app)
    [m]('/api/v1' + p)
    .set(H);
  return body ? r.send(body) : r;
};
const data = (r) => r.body.data;
let A, B, W, G, s1, s2, g1;
let seq = 0;
const phone = () => '+9161' + String(Date.now()).slice(-6) + String(++seq).padStart(2, '0');
const student = async (o) =>
  data(
    await T('post', '/students', o.owner.H, {
      fullName: 'Stu' + ++seq,
      gender: 'male',
      dob: '2004-01-01',
      mobile: phone(),
    }).expect(201),
  );
async function site(o, code) {
  const H = o.owner.H;
  const br =
    (await T('get', '/organizations/branches', H)).body.data.rows[0] ||
    data(await T('post', '/organizations/branches', H, { code: 'MAIN', name: 'Main' }).expect(201));
  const hostel = data(
    await T('post', '/hostels', H, {
      branchId: br.id,
      code,
      name: 'Hostel ' + code,
      type: 'coed',
    }).expect(201),
  );
  const building = data(
    await T('post', '/buildings', H, { hostelId: hostel.id, code: 'B1', name: 'Block' }).expect(
      201,
    ),
  );
  const floor = data(
    await T('post', '/floors', H, { buildingId: building.id, floorNo: 1, name: 'F1' }).expect(201),
  );
  let rt = (await T('get', '/room-types', H)).body.data.rows.find((x) => x.name === '2-share');
  if (!rt)
    rt = data(
      await T('post', '/room-types', H, { name: '2-share', capacity: 2, baseRent: 3500 }).expect(
        201,
      ),
    );
  const room = data(
    await T('post', '/rooms', H, {
      floorId: floor.id,
      roomTypeId: rt.id,
      roomNo: `${code}-1`,
    }).expect(201),
  );
  const beds = data(await T('get', `/beds?roomId=${room.id}`, H)).rows;
  return { hostel, beds };
}
const allocate = (o, s, bed) =>
  T('post', '/allocations', o.owner.H, { studentId: s.id, bedId: bed.id }).expect(201);
const ymd = (d) => d.toISOString().slice(0, 10);
const day = (n) => ymd(new Date(Date.now() + n * 86400000));

beforeAll(async () => {
  A = await createOrg('OrgA');
  B = await createOrg('OrgB');
  W = await site(A, 'AW');
  G = await site(A, 'AG');
  await site(B, 'AB');
  s1 = await student(A);
  s2 = await student(A);
  g1 = await student(A);
  await allocate(A, s1, W.beds[0]);
  await allocate(A, s2, W.beds[1]);
  await allocate(A, g1, G.beds[0]);
}, 150000);
afterAll(async () => {
  await cleanup();
  await sequelize.close();
}, 90000);

describe('attendance', () => {
  const mark = (H, entries, date = day(0), hostelId = W.hostel.id) =>
    T('post', '/attendance/mark', H, { hostelId, date, entries });
  test('roll call: roster lists active students; marking saves; re-marking needs edit and is audited', async () => {
    const r0 = data(await T('get', `/attendance/roster?hostelId=${W.hostel.id}`, A.owner.H));
    expect(r0.rows.map((x) => x.student_id).sort()).toEqual([s1.id, s2.id].sort());
    expect(r0.totals).toMatchObject({ students: 2, marked: 0 });
    const m = data(
      await mark(A.owner.H, [
        { studentId: s1.id, status: 'present' },
        { studentId: s2.id, status: 'absent', note: 'Not in room' },
      ]).expect(200),
    );
    expect(m).toMatchObject({ created: 2, updated: 0 });
    const r1 = data(await T('get', `/attendance/roster?hostelId=${W.hostel.id}`, A.owner.H));
    expect(r1.totals).toMatchObject({ marked: 2, present: 1, absent: 1 });
    // same data again: nothing to change
    expect(
      data(await mark(A.owner.H, [{ studentId: s1.id, status: 'present' }]).expect(200)).saved,
    ).toBe(0);
    // correction
    const c = data(await mark(A.owner.H, [{ studentId: s2.id, status: 'late' }]).expect(200));
    expect(c).toMatchObject({ updated: 1, created: 0 });
    const [[{ n }]] = await withTenant({ organizationId: A.id, userId: A.owner.user.id }, (ctx) =>
      sequelize.query("SELECT count(*)::int n FROM audit_logs WHERE entity='attendance'", {
        transaction: ctx.transaction,
      }),
    );
    expect(n).toBeGreaterThanOrEqual(2);
  });
  test('validation: future dates, other-hostel students, duplicates, leave without approval, unknown fields', async () => {
    await mark(A.owner.H, [{ studentId: s1.id, status: 'present' }], day(1)).expect(422);
    await mark(A.owner.H, [{ studentId: g1.id, status: 'present' }]).expect(422); // g1 lives in the other hostel
    await mark(A.owner.H, [
      { studentId: s1.id, status: 'present' },
      { studentId: s1.id, status: 'absent' },
    ]).expect(422);
    await mark(A.owner.H, [{ studentId: s1.id, status: 'leave' }], day(0)).expect(422);
    await mark(A.owner.H, [{ studentId: s1.id, status: 'maybe' }]).expect(400);
    await T('post', '/attendance/mark', A.owner.H, {
      hostelId: W.hostel.id,
      date: day(0),
      entries: [{ studentId: s1.id, status: 'present' }],
      organization_id: B.id,
    }).expect(400);
  });
  test('summary counts and percentage; record history; range limit', async () => {
    await mark(A.owner.H, [{ studentId: s1.id, status: 'absent' }], day(-1)).expect(200);
    const s = data(
      await T(
        'get',
        `/attendance/summary?hostelId=${W.hostel.id}&from=${day(-3)}&to=${day(0)}`,
        A.owner.H,
      ),
    );
    const row1 = s.rows.find((x) => x.student_id === s1.id);
    expect(row1).toMatchObject({ present: 1, absent: 1, marked: 2, percentage: 50 });
    await T(
      'get',
      `/attendance/summary?hostelId=${W.hostel.id}&from=${day(-200)}&to=${day(0)}`,
      A.owner.H,
    ).expect(422);
    const rec = data(await T('get', `/attendance/records?studentId=${s1.id}`, A.owner.H));
    expect(rec.rows.length).toBe(2);
  });
  test('isolation and scope: another organization cannot see or mark; a hostel-scoped warden only their hostel', async () => {
    await T('get', `/attendance/roster?hostelId=${W.hostel.id}`, B.owner.H).expect(422);
    await mark(B.owner.H, [{ studentId: s1.id, status: 'present' }]).expect(422);
    const role = data(await T('get', '/rbac/roles', A.owner.H)).find((r) => r.code === 'warden');
    const warden = await addUser(A.id, { type: 'staff' });
    await T('post', `/rbac/members/${warden.member.id}/roles`, A.owner.H, {
      roleId: role.id,
      hostelId: W.hostel.id,
    }).expect(201);
    await T('get', `/attendance/roster?hostelId=${W.hostel.id}`, warden.H).expect(200);
    await T('get', `/attendance/roster?hostelId=${G.hostel.id}`, warden.H).expect(403);
    await mark(warden.H, [{ studentId: s1.id, status: 'present' }], day(0), G.hostel.id).expect(
      403,
    );
    const none = await addUser(A.id, { type: 'staff' });
    await T('get', `/attendance/roster?hostelId=${W.hostel.id}`, none.H).expect(403);
  });
});

describe('leave', () => {
  let leave;
  const body = (extra = {}) => ({
    studentId: s1.id,
    leaveType: 'home',
    fromDate: day(2),
    toDate: day(4),
    reason: 'Family function',
    ...extra,
  });
  test('request, overlap and date rules, edit while pending', async () => {
    leave = data(await T('post', '/leaves', A.owner.H, body()).expect(201));
    expect(leave).toMatchObject({ status: 'pending', days: 3, hostel_id: W.hostel.id });
    await T('post', '/leaves', A.owner.H, body({ fromDate: day(4), toDate: day(6) })).expect(422); // overlaps
    await T('post', '/leaves', A.owner.H, body({ fromDate: day(8), toDate: day(7) })).expect(422);
    await T(
      'post',
      '/leaves',
      A.owner.H,
      body({ studentId: s2.id, fromDate: day(-30), toDate: day(-29) }),
    ).expect(422);
    await T(
      'post',
      '/leaves',
      A.owner.H,
      body({ studentId: s2.id, fromDate: day(1), toDate: day(300) }),
    ).expect(422);
    await T('post', '/leaves', A.owner.H, body({ studentId: s2.id, leaveType: 'party' })).expect(
      400,
    );
    const u = data(
      await T('patch', `/leaves/${leave.id}`, A.owner.H, { destination: 'Pune' }).expect(200),
    );
    expect(u.destination).toBe('Pune');
  });
  test('maker-checker: the staff member who entered it cannot approve; a different approver can; the roster then shows on_leave', async () => {
    const clerk = await addUser(A.id, { type: 'staff' });
    const role = data(await T('get', '/rbac/roles', A.owner.H)).find((r) => r.code === 'warden');
    await T('post', `/rbac/members/${clerk.member.id}/roles`, A.owner.H, {
      roleId: role.id,
    }).expect(201);
    const mine = data(
      await T(
        'post',
        '/leaves',
        clerk.H,
        body({ studentId: s2.id, fromDate: day(0), toDate: day(1) }),
      ).expect(201),
    );
    await T('post', `/leaves/${mine.id}/approve`, clerk.H, {}).expect(403);
    await T('post', `/leaves/${mine.id}/reject`, A.owner.H, { note: 'no' }).expect(400); // reason too short
    const ok = data(await T('post', `/leaves/${mine.id}/approve`, A.owner.H, {}).expect(200));
    expect(ok.status).toBe('approved');
    await T('post', `/leaves/${mine.id}/approve`, A.owner.H, {}).expect(422); // already decided
    await T('patch', `/leaves/${mine.id}`, A.owner.H, { reason: 'changed' }).expect(422); // no longer pending
    const roster = data(await T('get', `/attendance/roster?hostelId=${W.hostel.id}`, A.owner.H));
    expect(roster.rows.find((r) => r.student_id === s2.id).on_leave).toBe(true);
    // approved leave allows marking "leave" for that day
    await T('post', '/attendance/mark', A.owner.H, {
      hostelId: W.hostel.id,
      date: day(0),
      entries: [{ studentId: s2.id, status: 'leave' }],
    }).expect(200);
  });
  test('reject needs a note; cancel works for pending and not-yet-finished approved; lists are scoped', async () => {
    const rej = data(
      await T('post', `/leaves/${leave.id}/reject`, A.owner.H, { note: 'Exams that week' }).expect(
        200,
      ),
    );
    expect(rej).toMatchObject({ status: 'rejected', decision_note: 'Exams that week' });
    await T('post', `/leaves/${leave.id}/cancel`, A.owner.H, {}).expect(422);
    const again = data(await T('post', '/leaves', A.owner.H, body()).expect(201)); // dates are free again
    expect(
      data(await T('post', `/leaves/${again.id}/cancel`, A.owner.H, {}).expect(200)).status,
    ).toBe('cancelled');
    const all = data(await T('get', '/leaves?limit=50', A.owner.H)).rows;
    expect(all.length).toBeGreaterThanOrEqual(3);
    expect(
      data(await T('get', `/leaves?q=${encodeURIComponent('Stu')}`, A.owner.H)).rows.length,
    ).toBeGreaterThan(0);
    const other = data(await T('get', '/leaves', B.owner.H)).rows;
    expect(other).toHaveLength(0);
    await T('patch', `/leaves/${leave.id}`, B.owner.H, { reason: 'hack' }).expect(404);
  });
});

describe('hostel dashboard', () => {
  test('one hostel: beds, students, money, attendance and leave insights; scoped and isolated', async () => {
    await T('post', '/attendance/mark', A.owner.H, {
      hostelId: W.hostel.id,
      date: day(0),
      entries: [{ studentId: s1.id, status: 'present' }],
    }).expect(200);
    const d = data(await T('get', `/dashboard/hostels/${W.hostel.id}`, A.owner.H).expect(200));
    expect(d.hostel.id).toBe(W.hostel.id);
    expect(d.beds).toMatchObject({ total: 2, occupied: 2 });
    expect(d.students).toMatchObject({ active: 2 });
    expect(d.attendance.today.marked).toBeGreaterThanOrEqual(1);
    expect(d.attendance.series).toHaveLength(7);
    expect(d.finance.collectedSeries).toHaveLength(6);
    expect(d.leaves).toBeDefined();
    expect(d.expenses).toBeDefined();
    // only this hostel's numbers
    const g = data(await T('get', `/dashboard/hostels/${G.hostel.id}`, A.owner.H).expect(200));
    expect(g.beds.total).toBe(2);
    expect(g.students.active).toBe(1);
    await T('get', `/dashboard/hostels/${W.hostel.id}`, B.owner.H).expect(404);
    const role = data(await T('get', '/rbac/roles', A.owner.H)).find((r) => r.code === 'warden');
    const w = await addUser(A.id, { type: 'staff' });
    await T('post', `/rbac/members/${w.member.id}/roles`, A.owner.H, {
      roleId: role.id,
      hostelId: G.hostel.id,
    }).expect(201);
    await T('get', `/dashboard/hostels/${W.hostel.id}`, w.H).expect(403);
    const mine = data(await T('get', `/dashboard/hostels/${G.hostel.id}`, w.H).expect(200));
    expect(mine.finance).toBeUndefined(); // a warden holds no fee rights
    expect(mine.attendance).toBeDefined();
  });
});
