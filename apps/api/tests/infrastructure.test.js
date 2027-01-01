const request = require('supertest');
const { createApp } = require('../app/app');
const { sequelize } = require('../app/db/models');
const { withTenant } = require('../app/db/tenant');
const { createOrg, addUser, cleanup, setSubscription } = require('./fixtures');

const app = createApp();
const T = (m, p, H, body) => {
  const r = request(app)
    [m]('/api/v1' + p)
    .set(H);
  return body ? r.send(body) : r;
};
const data = (r) => r.body.data;
let A, B, S;
const sql = (org, user, q, replacements = {}) =>
  withTenant({ organizationId: org.id, userId: user.user.id }, (ctx) =>
    sequelize.query(q, { replacements, transaction: ctx.transaction }),
  );

/** branch > hostel > building > floor > room type for an org. */
async function scaffold(o, tag = 'H1', { type = 'boys', cap = 3 } = {}) {
  const H = o.owner.H;
  let branch = (await T('get', '/organizations/branches', H)).body.data.rows[0];
  if (!branch)
    branch = data(
      await T('post', '/organizations/branches', H, { code: 'MAIN', name: 'Main' }).expect(201),
    );
  const hostel = data(
    await T('post', '/hostels', H, {
      branchId: branch.id,
      code: tag,
      name: 'Hostel ' + tag,
      type,
    }).expect(201),
  );
  const building = data(
    await T('post', '/buildings', H, { hostelId: hostel.id, code: 'B1', name: 'Block 1' }).expect(
      201,
    ),
  );
  const floor = data(
    await T('post', '/floors', H, {
      buildingId: building.id,
      floorNo: 1,
      name: 'First floor',
    }).expect(201),
  );
  let rt = (await T('get', '/room-types', H)).body.data.rows.find(
    (x) => x.name === `${cap}-sharing`,
  );
  if (!rt)
    rt = data(
      await T('post', '/room-types', H, {
        name: `${cap}-sharing`,
        capacity: cap,
        baseRent: 4500.5,
      }).expect(201),
    );
  return { branch, hostel, building, floor, rt };
}
beforeAll(async () => {
  A = await createOrg('OrgA');
  B = await createOrg('OrgB');
  S = await createOrg('Starter', { plan: 'starter' });
}, 90000);
afterAll(async () => {
  await cleanup();
  await sequelize.close();
}, 90000);

describe('hierarchy and rules', () => {
  let a;
  let room;
  test('builds hostel > building > floor > room > beds', async () => {
    a = await scaffold(A);
    expect(a.hostel.type).toBe('boys');
    expect(a.rt.base_rent).toBe('4500.50');
    const r = await T('post', '/rooms', A.owner.H, {
      floorId: a.floor.id,
      roomTypeId: a.rt.id,
      roomNo: '101',
    });
    expect(r.status).toBe(201);
    room = data(r);
    expect(room).toMatchObject({
      capacity: 3,
      beds: 3,
      hostel_id: a.hostel.id,
      building_id: a.building.id,
      floor_name: 'First floor',
    });
    const full = data(await T('get', `/rooms/${room.id}`, A.owner.H));
    expect(full.bedList.map((b) => b.bed_no)).toEqual(['1', '2', '3']);
    const h = data(await T('get', `/hostels/${a.hostel.id}`, A.owner.H));
    expect(h.beds).toEqual({ total: 3, available: 3, occupied: 0, reserved: 0, maintenance: 0 });
    const ov = data(await T('get', '/hostels/overview', A.owner.H));
    expect(ov.find((x) => x.id === a.hostel.id)).toMatchObject({ rooms: 1, beds: 3, available: 3 });
  });
  test('validation: strict bodies, bad enums, tenant id in body is refused', async () => {
    await T('post', '/hostels', A.owner.H, {
      branchId: a.branch.id,
      code: 'X1',
      name: 'X',
      type: 'mixed',
    }).expect(400);
    await T('post', '/hostels', A.owner.H, {
      branchId: a.branch.id,
      code: 'bad code!',
      name: 'X',
      type: 'boys',
    }).expect(400);
    await T('post', '/hostels', A.owner.H, {
      branchId: a.branch.id,
      code: 'X2',
      name: 'X',
      type: 'boys',
      organizationId: B.id,
    }).expect(400);
    await T('post', '/room-types', A.owner.H, { name: 'Huge', capacity: 99 }).expect(400);
    await T('post', '/room-types', A.owner.H, { name: 'Free', capacity: 2, baseRent: -5 }).expect(
      400,
    );
    await T('patch', `/rooms/${room.id}`, A.owner.H, {}).expect(400);
    await T('get', '/rooms/not-a-uuid', A.owner.H).expect(400);
  });
  test('duplicates are 409 (case-insensitive, scoped to the right parent)', async () => {
    await T('post', '/hostels', A.owner.H, {
      branchId: a.branch.id,
      code: 'h1',
      name: 'Dup',
      type: 'boys',
    }).expect(409);
    await T('post', '/rooms', A.owner.H, {
      floorId: a.floor.id,
      roomTypeId: a.rt.id,
      roomNo: '101',
    }).expect(409);
    await T('post', '/floors', A.owner.H, {
      buildingId: a.building.id,
      floorNo: 1,
      name: 'Again',
    }).expect(409);
    await T('post', '/room-types', A.owner.H, { name: '3-SHARING', capacity: 3 }).expect(409);
    await T('post', '/beds', A.owner.H, { roomId: room.id, bedNo: '1' }).expect(422); // full before duplicate
  });
  test('a room never holds more beds than its capacity (API and database)', async () => {
    const r = await T('post', '/beds', A.owner.H, { roomId: room.id, bedNo: '4' });
    expect(r.status).toBe(422);
    expect(r.body.error.message).toMatch(/full/);
    await expect(
      sql(
        A,
        A.owner,
        "INSERT INTO beds (organization_id, hostel_id, room_id, bed_no) VALUES (:o,:h,:r,'9')",
        { o: A.id, h: a.hostel.id, r: room.id },
      ),
    ).rejects.toThrow(/capacity/i);
    await T('patch', `/rooms/${room.id}`, A.owner.H, { capacity: 2 }).expect(422); // 3 beds exist
    expect(data(await T('patch', `/rooms/${room.id}`, A.owner.H, { capacity: 4 })).capacity).toBe(
      4,
    );
    expect(
      data(await T('post', '/beds', A.owner.H, { roomId: room.id, bedNo: '4' }).expect(201)).bed_no,
    ).toBe('4');
  });
  test('room type changes do not rewrite existing rooms; used types cannot be deleted', async () => {
    await T('patch', `/room-types/${a.rt.id}`, A.owner.H, { capacity: 4 }).expect(200);
    expect(data(await T('get', `/rooms/${room.id}`, A.owner.H)).capacity).toBe(4);
    await T('delete', `/room-types/${a.rt.id}`, A.owner.H).expect(409);
  });
  test('bulk create is all-or-nothing and pads numbers', async () => {
    const ok = await T('post', '/rooms/bulk', A.owner.H, {
      floorId: a.floor.id,
      roomTypeId: a.rt.id,
      prefix: 'B-',
      from: 1,
      to: 4,
      pad: 2,
    });
    expect(ok.status).toBe(201);
    expect(data(ok).rooms).toEqual(['B-01', 'B-02', 'B-03', 'B-04']);
    const before = (await T('get', '/beds?limit=100', A.owner.H)).body.data.meta.total;
    await T('post', '/rooms/bulk', A.owner.H, {
      floorId: a.floor.id,
      roomTypeId: a.rt.id,
      prefix: 'B-',
      from: 3,
      to: 8,
      pad: 2,
    }).expect(409); // B-03 exists
    expect((await T('get', '/beds?limit=100', A.owner.H)).body.data.meta.total).toBe(before);
    expect((await T('get', '/rooms?q=B-07', A.owner.H)).body.data.rows.length).toBe(0);
    await T('post', '/rooms/bulk', A.owner.H, {
      floorId: a.floor.id,
      roomTypeId: a.rt.id,
      from: 1,
      to: 500,
    }).expect(422);
  });
  test('beds in use are protected from the infrastructure API', async () => {
    const beds = data(await T('get', `/beds?roomId=${room.id}`, A.owner.H)).rows;
    const [b1, b2] = beds;
    expect(
      data(await T('patch', `/beds/${b1.id}`, A.owner.H, { status: 'maintenance' })).status,
    ).toBe('maintenance');
    expect(
      data(await T('patch', `/beds/${b1.id}`, A.owner.H, { status: 'available' })).status,
    ).toBe('available');
    await T('patch', `/beds/${b1.id}`, A.owner.H, { status: 'occupied' }).expect(400); // not an allowed value here
    await sql(A, A.owner, "UPDATE beds SET status='occupied' WHERE id=:id", { id: b2.id }); // what the allocation module will do
    await T('patch', `/beds/${b2.id}`, A.owner.H, { status: 'maintenance' }).expect(422);
    await T('delete', `/beds/${b2.id}`, A.owner.H).expect(422);
    await T('delete', `/rooms/${room.id}`, A.owner.H).expect(409);
    await T('patch', `/hostels/${a.hostel.id}`, A.owner.H, { type: 'girls' }).expect(422);
    await expect(
      sql(A, A.owner, 'UPDATE beds SET deleted_at = now() WHERE id=:id', { id: b2.id }),
    ).rejects.toThrow(/in use/i);
    expect(data(await T('get', `/hostels/${a.hostel.id}`, A.owner.H)).beds.occupied).toBe(1);
    await sql(A, A.owner, "UPDATE beds SET status='available' WHERE id=:id", { id: b2.id });
  });
  test('deletes go leaf-first and are soft', async () => {
    await T('delete', `/hostels/${a.hostel.id}`, A.owner.H).expect(409);
    await T('delete', `/buildings/${a.building.id}`, A.owner.H).expect(409);
    await T('delete', `/floors/${a.floor.id}`, A.owner.H).expect(409);
    // beds go first, then the rooms that held them
    for (const b of data(await T('get', '/beds?limit=100', A.owner.H)).rows)
      await T('delete', `/beds/${b.id}`, A.owner.H).expect(200);
    for (const r of data(await T('get', '/rooms?limit=100', A.owner.H)).rows)
      await T('delete', `/rooms/${r.id}`, A.owner.H).expect(200);
    await T('delete', `/floors/${a.floor.id}`, A.owner.H).expect(200);
    await T('delete', `/buildings/${a.building.id}`, A.owner.H).expect(200);
    await T('delete', `/hostels/${a.hostel.id}`, A.owner.H).expect(200);
    await T('get', `/hostels/${a.hostel.id}`, A.owner.H).expect(404);
    const [[row]] = await sql(
      A,
      A.owner,
      'SELECT deleted_at, (SELECT count(*) FROM beds WHERE hostel_id = :h AND deleted_at IS NULL)::int AS live FROM hostels WHERE id=:h',
      { h: a.hostel.id },
    );
    expect(row.deleted_at).not.toBeNull();
    expect(row.live).toBe(0);
    // the code is free again once deleted
    await T('post', '/hostels', A.owner.H, {
      branchId: a.branch.id,
      code: 'H1',
      name: 'Reborn',
      type: 'coed',
    }).expect(201);
  });
});

describe('tenant isolation', () => {
  let a;
  let b;
  beforeAll(async () => {
    a = await scaffold(A, 'ISO');
    b = await scaffold(B, 'ISO');
  }, 60000);
  test('another org cannot read or change these rows (404, never 403)', async () => {
    await T('get', `/hostels/${a.hostel.id}`, B.owner.H).expect(404);
    await T('patch', `/hostels/${a.hostel.id}`, B.owner.H, { name: 'hacked' }).expect(404);
    await T('delete', `/floors/${a.floor.id}`, B.owner.H).expect(404);
    expect((await T('get', '/hostels', B.owner.H)).body.data.rows.map((x) => x.id)).not.toContain(
      a.hostel.id,
    );
    expect(
      (await T('get', `/buildings?hostelId=${a.hostel.id}`, B.owner.H)).body.data.rows,
    ).toHaveLength(0);
  });
  test('cross-org references are refused by the API', async () => {
    await T('post', '/buildings', B.owner.H, {
      hostelId: a.hostel.id,
      code: 'X',
      name: 'X',
    }).expect(404);
    await T('post', '/rooms', B.owner.H, {
      floorId: a.floor.id,
      roomTypeId: b.rt.id,
      roomNo: '1',
    }).expect(404);
    await T('post', '/rooms', B.owner.H, {
      floorId: b.floor.id,
      roomTypeId: a.rt.id,
      roomNo: '1',
    }).expect(404);
    await T('post', '/hostels', B.owner.H, {
      branchId: a.branch.id,
      code: 'Z',
      name: 'Z',
      type: 'boys',
    }).expect(404);
  });
  test('and by the database: composite foreign keys + RLS', async () => {
    await expect(
      sql(
        B,
        B.owner,
        "INSERT INTO buildings (organization_id, hostel_id, code, name) VALUES (:o,:h,'Q','Q')",
        { o: B.id, h: a.hostel.id },
      ),
    ).rejects.toThrow();
    await expect(
      sql(
        B,
        B.owner,
        "INSERT INTO buildings (organization_id, hostel_id, code, name) VALUES (:o,:h,'Q','Q')",
        { o: A.id, h: a.hostel.id },
      ),
    ).rejects.toThrow();
    const [rows] = await sql(B, B.owner, 'SELECT id FROM hostels');
    expect(rows.every((r) => r.id !== a.hostel.id)).toBe(true);
  });
  test('facilities: scope rules and cross-tenant ids', async () => {
    const roomOnly = data(
      await T('post', '/facilities', A.owner.H, { name: 'Study desk', scope: 'room' }).expect(201),
    );
    const both = data(await T('post', '/facilities', A.owner.H, { name: 'WiFi' }).expect(201));
    const foreign = data(await T('post', '/facilities', B.owner.H, { name: 'WiFi' }).expect(201)); // same name in another org is fine
    await T('post', '/facilities', A.owner.H, { name: 'wifi' }).expect(409);
    await T('put', `/hostels/${a.hostel.id}/facilities`, A.owner.H, {
      facilityIds: [roomOnly.id],
    }).expect(422);
    await T('put', `/hostels/${a.hostel.id}/facilities`, A.owner.H, {
      facilityIds: [foreign.id],
    }).expect(422);
    await T('put', `/hostels/${a.hostel.id}/facilities`, A.owner.H, {
      facilityIds: [both.id, both.id],
    }).expect(200);
    expect(
      data(await T('get', `/hostels/${a.hostel.id}`, A.owner.H)).facilities.map((f) => f.name),
    ).toEqual(['WiFi']);
    const room = data(
      await T('post', '/rooms', A.owner.H, {
        floorId: a.floor.id,
        roomTypeId: a.rt.id,
        roomNo: 'F1',
      }),
    );
    await T('put', `/rooms/${room.id}/facilities`, A.owner.H, {
      facilityIds: [roomOnly.id, both.id],
    }).expect(200);
    expect(data(await T('get', `/rooms/${room.id}`, A.owner.H)).facilities).toHaveLength(2);
    expect((await T('get', '/facilities?scope=room', A.owner.H)).body.data.rows).toHaveLength(2);
  });
});

describe('permissions and hostel scope', () => {
  let a;
  let b;
  let scoped;
  let plain;
  beforeAll(async () => {
    a = await scaffold(A, 'SC1');
    b = await scaffold(A, 'SC2');
    const adminRole = data(await T('get', '/rbac/roles', A.owner.H)).find(
      (r) => r.code === 'organization_admin',
    );
    scoped = await addUser(A.id, { type: 'staff' });
    plain = await addUser(A.id, { type: 'staff' });
    await T('post', `/rbac/members/${scoped.member.id}/roles`, A.owner.H, {
      roleId: adminRole.id,
      hostelId: a.hostel.id,
    }).expect(201);
    await T('post', '/rooms', A.owner.H, {
      floorId: a.floor.id,
      roomTypeId: a.rt.id,
      roomNo: 'S-1',
    }).expect(201);
    await T('post', '/rooms', A.owner.H, {
      floorId: b.floor.id,
      roomTypeId: a.rt.id,
      roomNo: 'S-2',
    }).expect(201);
  }, 90000);
  test('a user with no rights gets 403 everywhere', async () => {
    for (const p of [
      '/hostels',
      '/buildings',
      '/floors',
      '/rooms',
      '/beds',
      '/room-types',
      '/facilities',
      '/hostels/overview',
    ])
      await T('get', p, plain.H).expect(403);
    await T('post', '/hostels', plain.H, {
      branchId: a.branch.id,
      code: 'N',
      name: 'N',
      type: 'boys',
    }).expect(403);
  });
  test('a hostel-scoped manager only sees and edits their hostel', async () => {
    const hostels = data(await T('get', '/hostels', scoped.H)).rows.map((h) => h.id);
    expect(hostels).toEqual([a.hostel.id]);
    await T('get', `/hostels/${b.hostel.id}`, scoped.H).expect(403);
    expect(data(await T('get', '/rooms?limit=100', scoped.H)).rows.map((r) => r.room_no)).toEqual([
      'S-1',
    ]);
    expect(
      data(await T('get', '/beds?limit=100', scoped.H)).rows.every(
        (x) => x.hostel_id === a.hostel.id,
      ),
    ).toBe(true);
    expect(data(await T('get', '/hostels/overview', scoped.H)).map((x) => x.id)).toEqual([
      a.hostel.id,
    ]);
    const mine = data(await T('get', '/rooms?q=S-1', scoped.H)).rows[0];
    const theirs = data(await T('get', '/rooms?q=S-2', A.owner.H)).rows[0];
    await T('patch', `/rooms/${mine.id}`, scoped.H, { notes: 'ok' }).expect(200);
    await T('patch', `/rooms/${theirs.id}`, scoped.H, { notes: 'no' }).expect(403);
    await T('delete', `/rooms/${theirs.id}`, scoped.H).expect(403);
    await T('post', '/rooms', scoped.H, {
      floorId: b.floor.id,
      roomTypeId: a.rt.id,
      roomNo: 'S-9',
    }).expect(403);
    await T('post', '/buildings', scoped.H, { hostelId: b.hostel.id, code: 'Q', name: 'Q' }).expect(
      403,
    );
    await T('post', '/buildings', scoped.H, { hostelId: a.hostel.id, code: 'Q', name: 'Q' }).expect(
      201,
    );
  });
  test('creating or moving hostels needs organization-wide rights', async () => {
    await T('post', '/hostels', scoped.H, {
      branchId: a.branch.id,
      code: 'NEW',
      name: 'New',
      type: 'boys',
    }).expect(403);
    await T('patch', `/hostels/${a.hostel.id}`, scoped.H, { name: 'Renamed by manager' }).expect(
      200,
    );
    const br2 = data(
      await T('post', '/organizations/branches', A.owner.H, {
        code: 'B2',
        name: 'Branch 2',
      }).expect(201),
    );
    await T('patch', `/hostels/${a.hostel.id}`, scoped.H, { branchId: br2.id }).expect(403);
  });
  test('every change is audited', async () => {
    const [rows] = await sql(
      A,
      A.owner,
      "SELECT action, entity FROM audit_logs WHERE entity IN ('hostel','room','building')",
    );
    expect(rows.map((r) => r.action)).toEqual(
      expect.arrayContaining(['hostel.create', 'room.create', 'building.create', 'room.update']),
    );
  });
});

describe('plan limits', () => {
  let s;
  test('starter allows 2 hostels', async () => {
    s = await scaffold(S, 'P1');
    await T('post', '/hostels', S.owner.H, {
      branchId: s.branch.id,
      code: 'P2',
      name: 'P2',
      type: 'girls',
    }).expect(201);
    const r = await T('post', '/hostels', S.owner.H, {
      branchId: s.branch.id,
      code: 'P3',
      name: 'P3',
      type: 'girls',
    });
    expect(r.status).toBe(403);
    expect(r.body.error.code).toBe('PLAN_LIMIT_REACHED');
  });
  test('bed limit (100) blocks bulk creation as a whole', async () => {
    const big = data(
      await T('post', '/room-types', S.owner.H, { name: '10-dorm', capacity: 10 }).expect(201),
    );
    const ok = await T('post', '/rooms/bulk', S.owner.H, {
      floorId: s.floor.id,
      roomTypeId: big.id,
      prefix: 'D',
      from: 1,
      to: 9,
    }); // 90 beds
    expect(ok.status).toBe(201);
    const r = await T('post', '/rooms/bulk', S.owner.H, {
      floorId: s.floor.id,
      roomTypeId: big.id,
      prefix: 'E',
      from: 1,
      to: 2,
    }); // +20 > 100
    expect(r.status).toBe(403);
    expect(r.body.error.code).toBe('PLAN_LIMIT_REACHED');
    expect((await T('get', '/rooms?q=E', S.owner.H)).body.data.rows).toHaveLength(0);
    await T('post', '/rooms', S.owner.H, {
      floorId: s.floor.id,
      roomTypeId: big.id,
      roomNo: 'E1',
    }).expect(201); // exactly 100
    await T('post', '/rooms', S.owner.H, {
      floorId: s.floor.id,
      roomTypeId: big.id,
      roomNo: 'E2',
    }).expect(403);
  });
  test('upgrading the plan lifts the limit', async () => {
    await setSubscription(S.id, { plan: 'premium', status: 'active' });
    await T('post', '/rooms', S.owner.H, {
      floorId: s.floor.id,
      roomTypeId: s.rt.id,
      roomNo: 'E3',
    }).expect(201);
  });
  test('a lapsed subscription makes infrastructure read-only/blocked', async () => {
    await setSubscription(S.id, {
      plan: 'premium',
      status: 'active',
      periodEnd: new Date(Date.now() - 86400000),
    });
    await T('get', '/hostels', S.owner.H).expect(200);
    expect(
      (
        await T('post', '/hostels', S.owner.H, {
          branchId: s.branch.id,
          code: 'P9',
          name: 'P9',
          type: 'boys',
        })
      ).status,
    ).toBe(402);
  });
});
