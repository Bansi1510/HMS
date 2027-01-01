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
let A, B, nobody, branch, hostel, building, floor, rtype, room;

beforeAll(async () => {
  A = await createOrg('DepA');
  B = await createOrg('DepB');
  nobody = await addUser(A.id, { name: 'No rights' });
  const H = A.owner.H;
  branch = data(
    await T('post', '/organizations/branches', H, { code: 'MAIN', name: 'Main' }).expect(201),
  );
  hostel = data(
    await T('post', '/hostels', H, {
      branchId: branch.id,
      code: 'D1',
      name: 'Dep',
      type: 'coed',
    }).expect(201),
  );
}, 150000);
afterAll(async () => {
  await cleanup();
  await sequelize.close();
}, 90000);

describe('safe delete', () => {
  test('branch with hostel is blocked, hostel with building is blocked', async () => {
    const H = A.owner.H;
    await T('post', '/organizations/branches', H, { code: 'SPARE', name: 'Spare' }).expect(201);
    let r = await T('delete', `/organizations/branches/${branch.id}`, H).expect(409);
    expect(r.body.error.code).toBe('HAS_DEPENDENTS');
    building = data(
      await T('post', '/buildings', H, { hostelId: hostel.id, code: 'B1', name: 'Blk' }).expect(
        201,
      ),
    );
    r = await T('delete', `/hostels/${hostel.id}`, H).expect(409);
    expect(r.body.error.code).toBe('HAS_DEPENDENTS');
    const pre = data(await T('get', `/dependents/hostel/${hostel.id}`, H).expect(200));
    expect(pre.canDelete).toBe(false);
    expect(pre.dependents.some((d) => /building/.test(d.label))).toBe(true);
  });

  test('building -> floor -> room -> bed chain must be deleted bottom-up', async () => {
    const H = A.owner.H;
    floor = data(
      await T('post', '/floors', H, { buildingId: building.id, floorNo: 1, name: 'F1' }).expect(
        201,
      ),
    );
    await T('delete', `/buildings/${building.id}`, H).expect(409);
    rtype = data(
      await T('post', '/room-types', H, { name: 'Dbl', capacity: 2, baseRent: '1000' }).expect(201),
    );
    room = data(
      await T('post', '/rooms', H, {
        floorId: floor.id,
        roomTypeId: rtype.id,
        roomNo: '101',
      }).expect(201),
    );
    await T('delete', `/floors/${floor.id}`, H).expect(409);
    await T('delete', `/room-types/${rtype.id}`, H).expect(409);
    const pre = data(await T('get', `/dependents/room_type/${rtype.id}`, H).expect(200));
    expect(pre.canDelete).toBe(false);
    await T('delete', `/rooms/${room.id}`, H).expect((res) =>
      expect([200, 204, 409]).toContain(res.status),
    );
  });

  test('clean leaf deletes succeed and preflight agrees', async () => {
    const H = A.owner.H;
    const leaf = data(
      await T('post', '/room-types', H, { name: 'Leaf', capacity: 1, baseRent: '500' }).expect(201),
    );
    const pre = data(await T('get', `/dependents/room_type/${leaf.id}`, H).expect(200));
    expect(pre.canDelete).toBe(true);
    await T('delete', `/room-types/${leaf.id}`, H).expect((res) =>
      expect([200, 204]).toContain(res.status),
    );
  });

  test('isolation and permissions', async () => {
    await T('get', `/dependents/hostel/${hostel.id}`, B.owner.H).expect(404);
    await T('get', `/dependents/hostel/${hostel.id}`, nobody.H).expect(403);
    await T('get', `/dependents/nonsense/${hostel.id}`, A.owner.H).expect((res) =>
      expect([400, 404]).toContain(res.status),
    );
  });
});
