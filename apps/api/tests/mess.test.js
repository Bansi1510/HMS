const request = require('supertest');
const { createApp } = require('../app/app');
const { sequelize } = require('../app/db/models');
const { createOrg, addUser, cleanup } = require('./fixtures');

const app = createApp();
const T = (m, p, H, body) => {
  const r = request(app)
    [m]('/api/v1' + p)
    .set(H);
  return body ? r.send(body) : r;
};
const data = (r) => r.body.data;
let A, B, H1, H2, s1, s2, s3, nobody;
let seq = 0;
const phone = () => '+9162' + String(Date.now()).slice(-6) + String(++seq).padStart(2, '0');
const ymd = (d) => d.toISOString().slice(0, 10);
const day = (n) => ymd(new Date(Date.now() + n * 86400000));
const student = async (o) =>
  data(
    await T('post', '/students', o.owner.H, {
      fullName: 'MStu' + ++seq,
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
  let rt = (await T('get', '/room-types', H)).body.data.rows.find((x) => x.name === '3-share');
  if (!rt)
    rt = data(
      await T('post', '/room-types', H, { name: '3-share', capacity: 3, baseRent: 3000 }).expect(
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
  return { hostel, beds: data(await T('get', `/beds?roomId=${room.id}`, H)).rows };
}
const allocate = (o, s, bed) =>
  T('post', '/allocations', o.owner.H, { studentId: s.id, bedId: bed.id }).expect(201);

beforeAll(async () => {
  A = await createOrg('MessA');
  B = await createOrg('MessB');
  H1 = await site(A, 'MA');
  H2 = await site(A, 'MG');
  await site(B, 'MB');
  s1 = await student(A);
  s2 = await student(A);
  s3 = await student(A);
  await allocate(A, s1, H1.beds[0]);
  await allocate(A, s2, H1.beds[1]);
  await allocate(A, s3, H2.beds[0]);
  nobody = await addUser(A.id, { name: 'No rights' });
}, 150000);
afterAll(async () => {
  await cleanup();
  await sequelize.close();
}, 90000);

describe('mess', () => {
  let full, light;
  test('plans: create, duplicate name, at least one meal, edit, tenant isolation, rights', async () => {
    full = data(
      await T('post', '/mess/plans', A.owner.H, {
        hostelId: H1.hostel.id,
        name: 'Full board',
        monthlyPrice: '3200.50',
        hasSnacks: true,
      }).expect(201),
    );
    expect(full).toMatchObject({ monthly_price: '3200.50', has_snacks: true, has_lunch: true });
    light = data(
      await T('post', '/mess/plans', A.owner.H, {
        hostelId: H1.hostel.id,
        name: 'Lunch only',
        monthlyPrice: 1500,
        hasBreakfast: false,
        hasDinner: false,
      }).expect(201),
    );
    await T('post', '/mess/plans', A.owner.H, {
      hostelId: H1.hostel.id,
      name: 'FULL BOARD',
      monthlyPrice: 10,
    }).expect(409);
    await T('post', '/mess/plans', A.owner.H, {
      hostelId: H1.hostel.id,
      name: 'None',
      monthlyPrice: 10,
      hasBreakfast: false,
      hasLunch: false,
      hasDinner: false,
    }).expect(422);
    await T('post', '/mess/plans', A.owner.H, {
      hostelId: H1.hostel.id,
      name: 'Bad price',
      monthlyPrice: 10.555,
    }).expect(400);
    await T('post', '/mess/plans', A.owner.H, {
      hostelId: H1.hostel.id,
      name: 'Inject',
      monthlyPrice: 10,
      organizationId: B.id,
    }).expect(400);
    const up = data(
      await T('patch', `/mess/plans/${full.id}`, A.owner.H, { monthlyPrice: 3300 }).expect(200),
    );
    expect(up.monthly_price).toBe('3300.00');
    expect(data(await T('get', '/mess/plans', A.owner.H)).rows).toHaveLength(2);
    expect(data(await T('get', '/mess/plans', B.owner.H)).rows).toHaveLength(0);
    await T('patch', `/mess/plans/${full.id}`, B.owner.H, { name: 'xx' }).expect(404);
    await T('get', '/mess/plans', nobody.H).expect(403);
  });
  test('menu: empty week, save slots, clear a slot, validation', async () => {
    const m0 = data(await T('get', `/mess/menu?hostelId=${H1.hostel.id}`, A.owner.H));
    expect(m0.days).toHaveLength(7);
    expect(m0.days[1].meals.lunch).toBe('');
    await T('put', '/mess/menu', A.owner.H, {
      hostelId: H1.hostel.id,
      entries: [
        { dayOfWeek: 1, meal: 'lunch', items: 'Dal, rice, roti' },
        { dayOfWeek: 1, meal: 'dinner', items: 'Paneer' },
      ],
    }).expect(200);
    await T('put', '/mess/menu', A.owner.H, {
      hostelId: H1.hostel.id,
      entries: [{ dayOfWeek: 1, meal: 'dinner', items: '' }],
    }).expect(200);
    const m1 = data(await T('get', `/mess/menu?hostelId=${H1.hostel.id}`, A.owner.H));
    expect(m1.days[1].meals).toMatchObject({ lunch: 'Dal, rice, roti', dinner: '' });
    await T('put', '/mess/menu', A.owner.H, {
      hostelId: H1.hostel.id,
      entries: [{ dayOfWeek: 7, meal: 'lunch', items: 'x' }],
    }).expect(400);
    await T('put', '/mess/menu', nobody.H, {
      hostelId: H1.hostel.id,
      entries: [{ dayOfWeek: 1, meal: 'lunch', items: 'x' }],
    }).expect(403);
  });
  let sub1;
  test('subscriptions: join, one running per student, plan must belong to the hostel, pause/end', async () => {
    sub1 = data(
      await T('post', '/mess/subscriptions', A.owner.H, {
        studentId: s1.id,
        planId: full.id,
      }).expect(201),
    );
    expect(sub1).toMatchObject({ status: 'active', plan_name: 'Full board' });
    await T('post', '/mess/subscriptions', A.owner.H, {
      studentId: s1.id,
      planId: light.id,
    }).expect(409);
    await T('post', '/mess/subscriptions', A.owner.H, { studentId: s3.id, planId: full.id }).expect(
      422,
    ); // other hostel
    data(
      await T('post', '/mess/subscriptions', A.owner.H, {
        studentId: s2.id,
        planId: light.id,
      }).expect(201),
    );
    await T('delete', `/mess/plans/${full.id}`, A.owner.H).expect(422); // still subscribed
    const paused = data(
      await T('patch', `/mess/subscriptions/${sub1.id}`, A.owner.H, { status: 'paused' }).expect(
        200,
      ),
    );
    expect(paused.status).toBe('paused');
    await T('patch', `/mess/subscriptions/${sub1.id}`, A.owner.H, { status: 'active' }).expect(200);
    const q = data(
      await T('get', `/mess/subscriptions?hostelId=${H1.hostel.id}&q=MStu`, A.owner.H),
    );
    expect(q.rows.length).toBe(2);
  });
  test('mess attendance: roster follows the plan, marking, untick needs edit, no future', async () => {
    const lunch = (
      await T('get', `/mess/attendance/roster?hostelId=${H1.hostel.id}&meal=lunch`, A.owner.H)
    ).body.data;
    expect(lunch.rows.map((r) => r.student_id).sort()).toEqual([s1.id, s2.id].sort());
    const bf = data(
      await T('get', `/mess/attendance/roster?hostelId=${H1.hostel.id}&meal=breakfast`, A.owner.H),
    );
    expect(bf.rows.map((r) => r.student_id)).toEqual([s1.id]); // s2's plan has lunch only
    const body = (entries, date = day(0), meal = 'lunch') => ({
      hostelId: H1.hostel.id,
      date,
      meal,
      entries,
    });
    const m = data(
      await T(
        'post',
        '/mess/attendance/mark',
        A.owner.H,
        body([
          { studentId: s1.id, taken: true },
          { studentId: s2.id, taken: true },
        ]),
      ).expect(200),
    );
    expect(m).toMatchObject({ added: 2, removed: 0 });
    expect(
      data(
        await T(
          'post',
          '/mess/attendance/mark',
          A.owner.H,
          body([{ studentId: s1.id, taken: true }]),
        ),
      ).saved,
    ).toBe(0);
    await T(
      'post',
      '/mess/attendance/mark',
      A.owner.H,
      body([{ studentId: s2.id, taken: true }], day(0), 'breakfast'),
    ).expect(422);
    await T(
      'post',
      '/mess/attendance/mark',
      A.owner.H,
      body([{ studentId: s1.id, taken: true }], day(1)),
    ).expect(422);
    await T(
      'post',
      '/mess/attendance/mark',
      nobody.H,
      body([{ studentId: s1.id, taken: true }]),
    ).expect(403);
    const r = data(
      await T(
        'post',
        '/mess/attendance/mark',
        A.owner.H,
        body([{ studentId: s2.id, taken: false }]),
      ).expect(200),
    );
    expect(r.removed).toBe(1);
    const sum = data(
      await T(
        'get',
        `/mess/attendance/summary?hostelId=${H1.hostel.id}&from=${day(-2)}&to=${day(0)}`,
        A.owner.H,
      ),
    );
    expect(sum.totals.lunch).toBe(1);
    await T(
      'get',
      `/mess/attendance/summary?hostelId=${H1.hostel.id}&from=${day(-90)}&to=${day(0)}`,
      A.owner.H,
    ).expect(422);
  });
  test('ending a subscription frees the student and the plan', async () => {
    const e = data(
      await T('patch', `/mess/subscriptions/${sub1.id}`, A.owner.H, { status: 'ended' }).expect(
        200,
      ),
    );
    expect(e.status).toBe('ended');
    await T('patch', `/mess/subscriptions/${sub1.id}`, A.owner.H, { status: 'active' }).expect(422);
    data(
      await T('post', '/mess/subscriptions', A.owner.H, {
        studentId: s1.id,
        planId: light.id,
      }).expect(201),
    );
  });
});

describe('visitors', () => {
  let v;
  test('register, approve, check in / out, in-hostel count, masked id', async () => {
    v = data(
      await T('post', '/visitors', A.owner.H, {
        studentId: s1.id,
        visitorName: 'Parent One',
        phone: '9876543210',
        relation: 'Father',
        purpose: 'Meet',
        idProofType: 'aadhaar',
        idProofNo: '123412341234',
      }).expect(201),
    );
    expect(v).toMatchObject({ status: 'pending', id_proof_no: '••••••••1234' });
    await T('post', `/visitors/${v.id}/check-in`, A.owner.H).expect(422); // not approved yet
    await T('post', `/visitors/${v.id}/reject`, A.owner.H, { note: 'no' }).expect(400);
    await T('post', `/visitors/${v.id}/approve`, A.owner.H, {}).expect(200);
    await T('post', `/visitors/${v.id}/approve`, A.owner.H, {}).expect(422);
    await T('post', `/visitors/${v.id}/check-out`, A.owner.H).expect(422);
    const ci = data(await T('post', `/visitors/${v.id}/check-in`, A.owner.H).expect(200));
    expect(ci.status).toBe('checked_in');
    const l = data(await T('get', `/visitors?hostelId=${H1.hostel.id}`, A.owner.H));
    expect(l.meta.inside).toBe(1);
    expect(data(await T('post', `/visitors/${v.id}/check-out`, A.owner.H).expect(200)).status).toBe(
      'checked_out',
    );
    expect(data(await T('get', `/visitors?hostelId=${H1.hostel.id}`, A.owner.H)).meta.inside).toBe(
      0,
    );
  });
  test('reject needs a note, delete only pending/rejected, validation, isolation, rights', async () => {
    const v2 = data(
      await T('post', '/visitors', A.owner.H, {
        studentId: s2.id,
        visitorName: 'Guest Two',
      }).expect(201),
    );
    await T('post', `/visitors/${v2.id}/reject`, A.owner.H, { note: 'Not on the list' }).expect(
      200,
    );
    await T('delete', `/visitors/${v.id}`, A.owner.H).expect(422);
    await T('delete', `/visitors/${v2.id}`, A.owner.H).expect(200);
    await T('post', '/visitors', A.owner.H, { studentId: s2.id, visitorName: 'X' }).expect(400);
    await T('post', '/visitors', A.owner.H, {
      studentId: s2.id,
      visitorName: 'Guest',
      phone: 'abc',
    }).expect(400);
    await T('post', '/visitors', B.owner.H, { studentId: s2.id, visitorName: 'Guest' }).expect(422);
    expect(data(await T('get', '/visitors', B.owner.H)).rows).toHaveLength(0);
    await T('get', '/visitors', nobody.H).expect(403);
    await T('post', '/visitors', nobody.H, { studentId: s2.id, visitorName: 'Guest' }).expect(403);
    const day0 = data(await T('get', `/visitors?date=${day(0)}&q=Parent`, A.owner.H));
    expect(day0.rows).toHaveLength(1);
  });
});
