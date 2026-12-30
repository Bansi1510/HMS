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
let A, B, W, G; // W: boys hostel, G: girls hostel (org A)
let seq = 0;
const phone = () => '+9161' + String(Date.now()).slice(-6) + String(++seq).padStart(2, '0');
const sql = (org, q, replacements = {}) =>
  withTenant({ organizationId: org.id, userId: org.owner.user.id }, (ctx) =>
    sequelize.query(q, { replacements, transaction: ctx.transaction }),
  );
const student = async (o, gender = 'male', extra = {}) =>
  data(
    await T('post', '/students', o.owner.H, {
      fullName: 'S' + ++seq,
      gender,
      dob: '2004-01-01',
      mobile: phone(),
      ...extra,
    }).expect(201),
  );
const bedsOf = async (o, roomId) => data(await T('get', `/beds?roomId=${roomId}`, o.owner.H)).rows;
async function site(o, code, type, rooms = 2) {
  const H = o.owner.H;
  const br =
    (await T('get', '/organizations/branches', H)).body.data.rows[0] ||
    data(await T('post', '/organizations/branches', H, { code: 'MAIN', name: 'Main' }).expect(201));
  const hostel = data(
    await T('post', '/hostels', H, { branchId: br.id, code, name: 'Hostel ' + code, type }).expect(
      201,
    ),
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
  const rs = [];
  for (let i = 1; i <= rooms; i++)
    rs.push(
      data(
        await T('post', '/rooms', H, {
          floorId: floor.id,
          roomTypeId: rt.id,
          roomNo: `${code}-${i}`,
        }).expect(201),
      ),
    );
  const beds = [];
  for (const r of rs) beds.push(...(await bedsOf(o, r.id)));
  return { hostel, floor, rt, rooms: rs, beds };
}
beforeAll(async () => {
  A = await createOrg('OrgA');
  B = await createOrg('OrgB');
  W = await site(A, 'BOYS', 'boys');
  G = await site(A, 'GIRLS', 'girls');
  await site(B, 'BX', 'coed');
}, 120000);
afterAll(async () => {
  await cleanup();
  await sequelize.close();
}, 90000);

describe('allocate', () => {
  let s;
  let al;
  test('allocates, snapshots the rent, occupies the bed, assigns the hostel', async () => {
    s = await student(A);
    expect(s.hostel_id).toBeNull();
    const r = await T('post', '/allocations', A.owner.H, { studentId: s.id, bedId: W.beds[0].id });
    expect(r.status).toBe(201);
    al = data(r);
    expect(al).toMatchObject({
      status: 'active',
      rent: '3500.00',
      student_id: s.id,
      hostel_id: W.hostel.id,
      room_no: 'BOYS-1',
    });
    expect(al.check_in_at).not.toBeNull();
    expect(
      data(await T('get', `/beds?roomId=${W.rooms[0].id}`, A.owner.H)).rows.find(
        (b) => b.id === W.beds[0].id,
      ).status,
    ).toBe('occupied');
    expect(data(await T('get', `/students/${s.id}`, A.owner.H)).hostel_id).toBe(W.hostel.id);
    expect(data(await T('get', `/hostels/${W.hostel.id}`, A.owner.H)).beds.occupied).toBe(1);
    expect(data(await T('patch', `/allocations/${al.id}`, A.owner.H, { rent: 4000.5 })).rent).toBe(
      '4000.50',
    );
  });
  test('rules: one bed per student, one student per bed, gender, student/bed/room state', async () => {
    await T('post', '/allocations', A.owner.H, { studentId: s.id, bedId: W.beds[1].id }).expect(
      409,
    ); // already has a bed
    const s2 = await student(A);
    expect(
      (await T('post', '/allocations', A.owner.H, { studentId: s2.id, bedId: W.beds[0].id }))
        .status,
    ).toBe(422); // bed taken
    const f = await student(A, 'female');
    const rr = await T('post', '/allocations', A.owner.H, { studentId: f.id, bedId: W.beds[1].id });
    expect(rr.status).toBe(422);
    expect(rr.body.error.message).toMatch(/gender/);
    await T('post', '/allocations', A.owner.H, { studentId: f.id, bedId: G.beds[0].id }).expect(
      201,
    );
    const inactive = await student(A);
    await T('post', `/students/${inactive.id}/status`, A.owner.H, {
      status: 'inactive',
      reason: 'On leave of absence',
    }).expect(200);
    await T('post', '/allocations', A.owner.H, {
      studentId: inactive.id,
      bedId: W.beds[1].id,
    }).expect(422);
    await T('patch', `/beds/${W.beds[1].id}`, A.owner.H, { status: 'maintenance' }).expect(200);
    await T('post', '/allocations', A.owner.H, { studentId: s2.id, bedId: W.beds[1].id }).expect(
      422,
    ); // bed in maintenance
    await T('patch', `/beds/${W.beds[1].id}`, A.owner.H, { status: 'available' }).expect(200);
    await T('patch', `/rooms/${W.rooms[1].id}`, A.owner.H, { status: 'maintenance' }).expect(200);
    await T('post', '/allocations', A.owner.H, { studentId: s2.id, bedId: W.beds[2].id }).expect(
      422,
    ); // room in maintenance
    await T('patch', `/rooms/${W.rooms[1].id}`, A.owner.H, { status: 'available' }).expect(200);
    await T('post', '/allocations', A.owner.H, {
      studentId: s2.id,
      bedId: '11111111-1111-4111-8111-111111111111',
    }).expect(404);
    await T('post', '/allocations', A.owner.H, {
      studentId: s2.id,
      bedId: W.beds[1].id,
      organizationId: B.id,
    }).expect(400);
    await T('post', '/allocations', A.owner.H, {
      studentId: s2.id,
      bedId: W.beds[1].id,
      rent: -1,
    }).expect(400);
  });
  test('the database refuses what the API forbids', async () => {
    const [[x]] = await sql(
      A,
      'SELECT student_id, bed_id, room_id, hostel_id FROM bed_allocations WHERE id=:id',
      { id: al.id },
    );
    const other = await student(A);
    await expect(
      sql(
        A,
        "INSERT INTO bed_allocations (organization_id, student_id, bed_id, room_id, hostel_id, status, start_date) VALUES (:o,:s,:b,:r,:h,'active',CURRENT_DATE)",
        { o: A.id, s: other.id, b: x.bed_id, r: x.room_id, h: x.hostel_id },
      ),
    ).rejects.toThrow(); // bed live
    await expect(
      sql(
        A,
        "INSERT INTO bed_allocations (organization_id, student_id, bed_id, room_id, hostel_id, status, start_date) VALUES (:o,:s,:b,:r,:h,'active',CURRENT_DATE)",
        { o: A.id, s: x.student_id, b: W.beds[3].id, r: W.rooms[1].id, h: x.hostel_id },
      ),
    ).rejects.toThrow(); // student live
    await expect(
      sql(
        A,
        "INSERT INTO bed_allocations (organization_id, student_id, bed_id, room_id, hostel_id, status, start_date) VALUES (:o,:s,:b,:r,:h,'active',CURRENT_DATE)",
        { o: A.id, s: other.id, b: W.beds[3].id, r: W.rooms[0].id, h: x.hostel_id },
      ),
    ).rejects.toThrow(/match/); // wrong room for bed
    await expect(
      sql(A, 'UPDATE bed_allocations SET student_id=:s WHERE id=:id', { s: other.id, id: al.id }),
    ).rejects.toThrow(/immutable/);
    await expect(sql(A, 'DELETE FROM room_transfers')).rejects.toThrow();
    await expect(sql(A, "UPDATE room_transfers SET reason='x'")).rejects.toThrow();
  });
  test('two students racing for one bed: exactly one wins', async () => {
    const [a, b] = [await student(A), await student(A)];
    const rs = await Promise.all(
      [a, b].map((x) =>
        T('post', '/allocations', A.owner.H, { studentId: x.id, bedId: W.beds[2].id }),
      ),
    );
    expect(rs.map((r) => r.status).sort()).toEqual([201, 422]);
    const bedStatus = data(await T('get', `/beds?roomId=${W.rooms[1].id}`, A.owner.H)).rows.find(
      (x) => x.id === W.beds[2].id,
    ).status;
    expect(bedStatus).toBe('occupied');
  });
  test('one student racing for two beds: exactly one wins and only one bed is taken', async () => {
    const x = await student(A);
    const rs = await Promise.all([
      T('post', '/allocations', A.owner.H, { studentId: x.id, bedId: W.beds[1].id }),
      T('post', '/allocations', A.owner.H, { studentId: x.id, bedId: W.beds[3].id }),
    ]);
    expect(rs.map((r) => r.status).sort()).toEqual([201, 409]);
    const free = (await T('get', '/beds?status=available&hostelId=' + W.hostel.id, A.owner.H)).body
      .data.rows.length;
    expect(free).toBe(1);
  });
});

describe('reservation, check-in, cancel, vacate', () => {
  let s;
  const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
  test('a future start date reserves the bed; check-in waits for the date', async () => {
    s = await student(A, 'female');
    const bed = G.beds[1];
    const r = data(
      await T('post', '/allocations', A.owner.H, {
        studentId: s.id,
        bedId: bed.id,
        startDate: tomorrow,
      }).expect(201),
    );
    expect(r).toMatchObject({ status: 'reserved', check_in_at: null });
    expect(
      data(await T('get', `/beds?roomId=${G.rooms[0].id}`, A.owner.H)).rows.find(
        (b) => b.id === bed.id,
      ).status,
    ).toBe('reserved');
    await T('post', `/allocations/${r.id}/check-in`, A.owner.H).expect(422);
    await T('post', `/allocations/${r.id}/vacate`, A.owner.H, {
      reason: 'not yet checked in',
    }).expect(422);
    await sql(A, 'UPDATE bed_allocations SET start_date = CURRENT_DATE WHERE id=:id', { id: r.id });
    expect(data(await T('post', `/allocations/${r.id}/check-in`, A.owner.H)).status).toBe('active');
    await T('post', `/allocations/${r.id}/check-in`, A.owner.H).expect(422);
  });
  test('cancelling a reservation frees the bed; reason required; active ones cannot be cancelled', async () => {
    const x = await student(A, 'female');
    const r = data(
      await T('post', '/allocations', A.owner.H, {
        studentId: x.id,
        bedId: G.beds[3].id,
        startDate: tomorrow,
      }).expect(201),
    );
    await T('post', `/allocations/${r.id}/cancel`, A.owner.H, {}).expect(400);
    expect(
      data(
        await T('post', `/allocations/${r.id}/cancel`, A.owner.H, {
          reason: 'Admission withdrawn',
        }),
      ).status,
    ).toBe('cancelled');
    expect(
      data(await T('get', `/beds?roomId=${G.rooms[1].id}`, A.owner.H)).rows.find(
        (b) => b.id === G.beds[3].id,
      ).status,
    ).toBe('available');
    await T('post', `/allocations/${r.id}/cancel`, A.owner.H, { reason: 'again again' }).expect(
      422,
    );
    const [[row]] = await sql(A, 'SELECT status FROM bed_allocations WHERE id=:id', { id: r.id });
    expect(row.status).toBe('cancelled');
    await expect(
      sql(A, "UPDATE bed_allocations SET status='active' WHERE id=:id", { id: r.id }),
    ).rejects.toThrow(/closed/);
  });
  test('vacate: validates date and reason, frees the bed, allows re-allocation', async () => {
    const act = (await T('get', `/allocations?studentId=${s.id}&status=active`, A.owner.H)).body
      .data.rows[0];
    await T('post', `/allocations/${act.id}/vacate`, A.owner.H, {}).expect(400);
    await T('post', `/allocations/${act.id}/vacate`, A.owner.H, {
      reason: 'Course finished',
      checkOutDate: tomorrow,
    }).expect(422); // future
    await T('post', `/allocations/${act.id}/vacate`, A.owner.H, {
      reason: 'Course finished',
      checkOutDate: '2000-01-01',
    }).expect(422); // before start
    const v = data(
      await T('post', `/allocations/${act.id}/vacate`, A.owner.H, { reason: 'Course finished' }),
    );
    expect(v).toMatchObject({ status: 'ended', depositHeld: '0.00' });
    expect(v.check_out_at).not.toBeNull();
    await T('post', `/allocations/${act.id}/vacate`, A.owner.H, {
      reason: 'Course finished',
    }).expect(422);
    expect(
      data(await T('get', `/beds?roomId=${G.rooms[0].id}`, A.owner.H)).rows.find(
        (b) => b.id === act.bed_id,
      ).status,
    ).toBe('available');
    await T('post', '/allocations', A.owner.H, { studentId: s.id, bedId: act.bed_id }).expect(201); // history keeps the old row
    expect(
      (await T('get', `/allocations?studentId=${s.id}`, A.owner.H)).body.data.rows.length,
    ).toBe(2);
  });
});

describe('transfer', () => {
  let s;
  let al;
  beforeAll(async () => {
    s = await student(A, 'male');
    await T('patch', `/beds/${W.beds[0].id}`, A.owner.H, { status: 'maintenance' }).catch(() => {});
  }, 30000);
  test('moves atomically and records the transfer; failures change nothing', async () => {
    const free = (await T('get', `/beds?status=available&hostelId=${W.hostel.id}`, A.owner.H)).body
      .data.rows;
    expect(free.length).toBeGreaterThanOrEqual(0);
    // prepare: vacate one boys' bed so there is somewhere to go
    const occupied = (
      await T('get', `/allocations?hostelId=${W.hostel.id}&status=active`, A.owner.H)
    ).body.data.rows;
    const mover = occupied[0];
    const target = occupied[1];
    await T('post', `/allocations/${target.id}/vacate`, A.owner.H, {
      reason: 'Making room for test',
    }).expect(200);
    await T('post', `/allocations/${mover.id}/transfer`, A.owner.H, {
      bedId: mover.bed_id,
      reason: 'same bed here',
    }).expect(422);
    await T('post', `/allocations/${mover.id}/transfer`, A.owner.H, {
      bedId: G.beds[3].id,
      reason: 'wrong hostel type',
    }).expect(422); // girls' hostel
    const taken = occupied.find((o) => o.id !== mover.id && o.id !== target.id);
    if (taken)
      await T('post', `/allocations/${mover.id}/transfer`, A.owner.H, {
        bedId: taken.bed_id,
        reason: 'bed is occupied',
      }).expect(422);
    expect(data(await T('get', `/allocations/${mover.id}`, A.owner.H)).status).toBe('active'); // untouched after failures
    await T('post', `/allocations/${mover.id}/transfer`, A.owner.H, {
      bedId: target.bed_id,
    }).expect(400);
    const t = await T('post', `/allocations/${mover.id}/transfer`, A.owner.H, {
      bedId: target.bed_id,
      reason: 'Roommate request',
    });
    expect(t.status).toBe(201);
    al = data(t);
    expect(al).toMatchObject({
      status: 'active',
      bed_id: target.bed_id,
      transferred_from_id: mover.id,
    });
    expect(data(await T('get', `/allocations/${mover.id}`, A.owner.H))).toMatchObject({
      status: 'ended',
    });
    const beds = data(await T('get', `/beds?hostelId=${W.hostel.id}&limit=100`, A.owner.H)).rows;
    expect(beds.find((b) => b.id === mover.bed_id).status).toBe('available');
    expect(beds.find((b) => b.id === target.bed_id).status).toBe('occupied');
    const log = data(
      await T('get', `/allocations/transfers?studentId=${mover.student_id}`, A.owner.H),
    ).rows;
    expect(log).toHaveLength(1);
    expect(log[0].reason).toBe('Roommate request');
  });
  test('student record guards while a bed is held', async () => {
    const act = (
      await T('get', '/allocations?status=active&limit=100', A.owner.H)
    ).body.data.rows.find((x) => x.hostel_name === 'Hostel BOYS');
    await T('post', `/students/${act.student_id}/status`, A.owner.H, {
      status: 'alumni',
      reason: 'Graduated early',
    }).expect(422);
    await T('patch', `/students/${act.student_id}`, A.owner.H, { gender: 'female' }).expect(422);
    await T('patch', `/students/${act.student_id}`, A.owner.H, { hostelId: G.hostel.id }).expect(
      422,
    );
    await T('post', `/students/${act.student_id}/status`, A.owner.H, {
      status: 'inactive',
      reason: 'Medical leave',
    }).expect(200);
    await T('delete', `/students/${act.student_id}`, A.owner.H).expect(422); // still holds a bed
  });
  test('infrastructure refuses to remove or park beds that are in use', async () => {
    const act = (
      await T('get', '/allocations?status=active&limit=100', A.owner.H)
    ).body.data.rows.find((x) => x.hostel_name === 'Hostel GIRLS');
    await T('patch', `/beds/${act.bed_id}`, A.owner.H, { status: 'maintenance' }).expect(422);
    await T('delete', `/beds/${act.bed_id}`, A.owner.H).expect(422);
    await T('delete', `/rooms/${act.room_id}`, A.owner.H).expect(422);
  });
});

describe('scope, isolation, permissions', () => {
  let scoped;
  let plain;
  let sW;
  let sG;
  let alG;
  beforeAll(async () => {
    const role = data(await T('get', '/rbac/roles', A.owner.H)).find(
      (r) => r.code === 'organization_admin',
    );
    scoped = await addUser(A.id, { type: 'staff' });
    plain = await addUser(A.id, { type: 'staff' });
    await T('post', `/rbac/members/${scoped.member.id}/roles`, A.owner.H, {
      roleId: role.id,
      hostelId: G.hostel.id,
    }).expect(201);
    sG = await student(A, 'female', { hostelId: G.hostel.id });
    sW = await student(A, 'male', { hostelId: W.hostel.id });
  }, 90000);
  test('no rights → 403', async () => {
    for (const p of ['/allocations', '/allocations/transfers', '/deposits'])
      await T('get', p, plain.H).expect(403);
    await T('post', '/allocations', plain.H, { studentId: sG.id, bedId: G.beds[3].id }).expect(403);
  });
  test('a hostel-scoped manager allocates and sees only their hostel', async () => {
    const free = (await T('get', '/beds?status=available&hostelId=' + G.hostel.id, A.owner.H)).body
      .data.rows[0];
    alG = data(
      await T('post', '/allocations', scoped.H, { studentId: sG.id, bedId: free.id }).expect(201),
    );
    const freeW = (await T('get', '/beds?status=available&hostelId=' + W.hostel.id, A.owner.H)).body
      .data.rows[0];
    await T('post', '/allocations', scoped.H, { studentId: sW.id, bedId: freeW.id }).expect(403);
    const rows = (await T('get', '/allocations?limit=100', scoped.H)).body.data.rows;
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((r) => r.hostel_id === G.hostel.id)).toBe(true);
    const wAlloc = (await T('get', '/allocations?status=active&hostelId=' + W.hostel.id, A.owner.H))
      .body.data.rows[0];
    await T('get', `/allocations/${wAlloc.id}`, scoped.H).expect(403);
    await T('post', `/allocations/${wAlloc.id}/vacate`, scoped.H, {
      reason: 'not my hostel',
    }).expect(403);
    await T('post', `/allocations/${alG.id}/vacate`, scoped.H, {
      reason: 'Left the hostel',
    }).expect(200);
  });
  test('tenant isolation', async () => {
    const bBed = data(await T('get', '/beds', B.owner.H)).rows[0];
    const bs = await student(B, 'male');
    const aAlloc = (await T('get', '/allocations?limit=1', A.owner.H)).body.data.rows[0];
    await T('get', `/allocations/${aAlloc.id}`, B.owner.H).expect(404);
    await T('post', `/allocations/${aAlloc.id}/vacate`, B.owner.H, {
      reason: 'cross tenant!',
    }).expect(404);
    await T('post', '/allocations', B.owner.H, { studentId: sG.id, bedId: bBed.id }).expect(404); // A's student
    await T('post', '/allocations', B.owner.H, { studentId: bs.id, bedId: G.beds[0].id }).expect(
      404,
    ); // A's bed
    expect((await T('get', '/allocations?limit=100', B.owner.H)).body.data.rows).toHaveLength(0);
    await expect(
      sql(
        B,
        "INSERT INTO bed_allocations (organization_id, student_id, bed_id, room_id, hostel_id, status, start_date) VALUES (:o,:s,:b,:r,:h,'active',CURRENT_DATE)",
        { o: B.id, s: bs.id, b: G.beds[0].id, r: G.rooms[0].id, h: G.hostel.id },
      ),
    ).rejects.toThrow();
  });
});

describe('security deposits', () => {
  let s;
  let dep;
  let al;
  beforeAll(async () => {
    s = await student(A, 'male');
    const free = (await T('get', '/beds?status=available&hostelId=' + W.hostel.id, A.owner.H)).body
      .data.rows[0];
    al = data(
      await T('post', '/allocations', A.owner.H, { studentId: s.id, bedId: free.id }).expect(201),
    );
  }, 60000);
  test('collection: exact decimals, receipts, validation, one account per student', async () => {
    for (const amount of [0, -5, 10.123, 'abc'])
      await T('post', '/deposits', A.owner.H, { studentId: s.id, amount, mode: 'cash' }).expect(
        400,
      );
    await T('post', '/deposits', A.owner.H, {
      studentId: s.id,
      amount: 100,
      mode: 'barter',
    }).expect(400);
    const r1 = await T('post', '/deposits', A.owner.H, {
      studentId: s.id,
      amount: 0.1,
      mode: 'cash',
    });
    expect(r1.status).toBe(201);
    dep = data(r1);
    expect(dep.receiptNo).toMatch(/^DEP\/\d{4}-\d{2}\/\d{5}$/);
    expect(dep.allocation_id).toBe(al.id);
    const r2 = data(
      await T('post', '/deposits', A.owner.H, {
        studentId: s.id,
        amount: 0.2,
        mode: 'upi',
        reference: 'UPI123',
      }).expect(201),
    );
    expect(r2.id).toBe(dep.id);
    expect(r2.balance).toBe('0.30');
    expect(r2.entries.map((e) => e.receipt_no)).toHaveLength(2);
    expect(Number(r2.receiptNo.slice(-5))).toBe(Number(dep.receiptNo.slice(-5)) + 1);
    expect(
      data(
        await T('post', '/deposits', A.owner.H, {
          studentId: s.id,
          amount: 4999.7,
          mode: 'bank',
        }).expect(201),
      ).balance,
    ).toBe('5000.00');
  });
  test('refund rules: not while allocated, never above the balance, concurrent refunds cannot overdraw', async () => {
    await T('post', `/deposits/${dep.id}/refund`, A.owner.H, { amount: 100, mode: 'cash' }).expect(
      422,
    ); // still allocated
    await T('post', `/allocations/${al.id}/vacate`, A.owner.H, {
      reason: 'Course finished',
    }).expect(200);
    await T('post', `/deposits/${dep.id}/refund`, A.owner.H, {
      amount: 5000.01,
      mode: 'cash',
    }).expect(422);
    const rs = await Promise.all(
      [1, 2].map(() =>
        T('post', `/deposits/${dep.id}/refund`, A.owner.H, {
          amount: 3000,
          mode: 'bank',
          reference: 'NEFT',
        }),
      ),
    );
    expect(rs.map((r) => r.status).sort()).toEqual([201, 422]);
    const d = data(await T('get', `/deposits/${dep.id}`, A.owner.H));
    expect(d.balance).toBe('2000.00');
    expect(d.collected).toBe('5000.00');
  });
  test('forfeit needs a reason and cannot exceed the balance; the ledger is append-only', async () => {
    await T('post', `/deposits/${dep.id}/forfeit`, A.owner.H, { amount: 500 }).expect(400);
    await T('post', `/deposits/${dep.id}/forfeit`, A.owner.H, {
      amount: 2000.01,
      reason: 'Damage to furniture',
    }).expect(422);
    const d = data(
      await T('post', `/deposits/${dep.id}/forfeit`, A.owner.H, {
        amount: 500,
        reason: 'Damage to furniture',
      }).expect(201),
    );
    expect(d.balance).toBe('1500.00');
    expect(d.entries.map((e) => e.kind)).toEqual([
      'collect',
      'collect',
      'collect',
      'refund',
      'forfeit',
    ]);
    await expect(sql(A, 'UPDATE deposit_transactions SET amount = 1')).rejects.toThrow();
    await expect(sql(A, 'DELETE FROM deposit_transactions')).rejects.toThrow();
    expect(
      (await T('get', '/deposits?held=true', A.owner.H)).body.data.rows.map((x) => x.id),
    ).toContain(dep.id);
  });
  test('isolation and scope', async () => {
    await T('get', `/deposits/${dep.id}`, B.owner.H).expect(404);
    await T('post', `/deposits/${dep.id}/refund`, B.owner.H, { amount: 1, mode: 'cash' }).expect(
      404,
    );
    await T('post', '/deposits', B.owner.H, { studentId: s.id, amount: 1, mode: 'cash' }).expect(
      404,
    );
    const scopedG = await addUser(A.id, { type: 'staff' });
    const role = data(await T('get', '/rbac/roles', A.owner.H)).find(
      (r) => r.code === 'organization_admin',
    );
    await T('post', `/rbac/members/${scopedG.member.id}/roles`, A.owner.H, {
      roleId: role.id,
      hostelId: G.hostel.id,
    }).expect(201);
    await T('get', `/deposits/${dep.id}`, scopedG.H).expect(403);
    await T('post', '/deposits', scopedG.H, { studentId: s.id, amount: 1, mode: 'cash' }).expect(
      403,
    );
    expect(
      (await T('get', '/deposits?limit=100', scopedG.H)).body.data.rows.map((x) => x.id),
    ).not.toContain(dep.id);
  });
});
