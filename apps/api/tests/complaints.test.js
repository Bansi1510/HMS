const request = require('supertest');
const { createApp } = require('../app/app');
const { sequelize, ComplaintComment } = require('../app/db/models');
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
let A, B, hostel, hostelB, room, student, cook, nobody, warden, accountant, maint;

async function mkHostel(o, code) {
  const H = o.owner.H;
  const br =
    (await T('get', '/organizations/branches', H)).body.data.rows[0] ||
    data(await T('post', '/organizations/branches', H, { code: 'MAIN', name: 'Main' }).expect(201));
  return data(
    await T('post', '/hostels', H, {
      branchId: br.id,
      code,
      name: 'Hostel ' + code,
      type: 'coed',
    }).expect(201),
  );
}
beforeAll(async () => {
  A = await createOrg('CmpA');
  B = await createOrg('CmpB');
  hostel = await mkHostel(A, 'CA');
  hostelB = await mkHostel(B, 'CB');
  const H = A.owner.H;
  const b = data(await T('post', '/buildings', H, { hostelId: hostel.id, code: 'B', name: 'B' }));
  const fl = data(await T('post', '/floors', H, { buildingId: b.id, floorNo: 1, name: 'F' }));
  const rt = data(await T('post', '/room-types', H, { name: 'Two', capacity: 2, baseRent: 1000 }));
  room = data(await T('post', '/rooms', H, { floorId: fl.id, roomTypeId: rt.id, roomNo: '101' }));
  student = data(
    await T('post', '/students', H, { fullName: 'Cmp Student', gender: 'male', dob: '2004-01-01' }),
  );
  cook = data(
    await T('post', '/staff', H, {
      hostelId: hostel.id,
      fullName: 'Fixer Fred',
      designation: 'maintenance',
      joiningDate: '2020-01-01',
      baseSalary: '10000',
    }).expect(201),
  );
  nobody = await addUser(A.id, { name: 'No rights' });
  warden = await addUser(A.id, { name: 'Warden', roleCode: 'warden' });
  accountant = await addUser(A.id, { name: 'Accountant', roleCode: 'accountant' });
  maint = await addUser(A.id, { name: 'Fixer', roleCode: 'maintenance_staff' });
}, 150000);
afterAll(async () => {
  await cleanup();
  await sequelize.close();
}, 90000);

describe('complaints', () => {
  let c1;
  const base = () => ({
    hostelId: hostel.id,
    title: 'Fan not working',
    category: 'electrical',
    priority: 'high',
  });
  test('create: ticket number, validation, refs, rights', async () => {
    c1 = data(
      await T('post', '/complaints', A.owner.H, {
        ...base(),
        description: 'Ceiling fan is stuck',
        roomId: room.id,
        studentId: student.id,
      }).expect(201),
    );
    expect(c1).toMatchObject({
      ticket_no: expect.stringMatching(/^CMP\/\d{4}-\d{2}\/\d{5}$/),
      status: 'open',
      room_no: '101',
      student_name: 'Cmp Student',
    });
    const c2 = data(await T('post', '/complaints', A.owner.H, base()).expect(201));
    expect(c2.ticket_no).not.toBe(c1.ticket_no);
    await T('post', '/complaints', A.owner.H, { ...base(), title: 'x' }).expect(400);
    await T('post', '/complaints', A.owner.H, { ...base(), category: 'bogus' }).expect(400);
    await T('post', '/complaints', A.owner.H, { ...base(), priority: 'asap' }).expect(400);
    await T('post', '/complaints', A.owner.H, { ...base(), hostelId: hostelB.id }).expect(422);
    await T('post', '/complaints', A.owner.H, {
      ...base(),
      roomId: '00000000-0000-4000-8000-000000000000',
    }).expect(422);
    await T('post', '/complaints', nobody.H, base()).expect(403);
    await T('post', '/complaints', accountant.H, base()).expect(403);
    await T('post', '/complaints', warden.H, base()).expect(201);
  });

  test('list, filters, summary, detail timeline and isolation', async () => {
    const all = data(await T('get', '/complaints', A.owner.H));
    expect(all.meta.total).toBeGreaterThanOrEqual(3);
    const q = data(await T('get', '/complaints?q=Cmp%20Student', A.owner.H));
    expect(q.rows.map((r) => r.id)).toEqual([c1.id]);
    expect(data(await T('get', '/complaints?status=resolved', A.owner.H)).rows).toHaveLength(0);
    expect(data(await T('get', '/complaints?priority=high&limit=1', A.owner.H)).rows).toHaveLength(
      1,
    );
    const sum = data(await T('get', '/complaints/summary', A.owner.H));
    expect(sum.by_status.open).toBeGreaterThanOrEqual(3);
    expect(sum.open_by_priority.high).toBeGreaterThanOrEqual(1);
    const d = data(await T('get', `/complaints/${c1.id}`, A.owner.H));
    expect(d.comments[0]).toMatchObject({ kind: 'system', body: 'Complaint raised' });
    expect(data(await T('get', '/complaints', B.owner.H)).rows).toHaveLength(0);
    await T('get', `/complaints/${c1.id}`, B.owner.H).expect(404);
    await T('post', `/complaints/${c1.id}/status`, B.owner.H, { status: 'in_progress' }).expect(
      404,
    );
    await T('get', '/complaints', nobody.H).expect(403);
  });

  test('edit only while open; assign moves it in progress', async () => {
    const e = data(
      await T('patch', `/complaints/${c1.id}`, A.owner.H, { priority: 'urgent' }).expect(200),
    );
    expect(e.priority).toBe('urgent');
    await T('patch', `/complaints/${c1.id}`, A.owner.H, {}).expect(400);
    await T('post', `/complaints/${c1.id}/assign`, A.owner.H, {
      staffId: '00000000-0000-4000-8000-000000000000',
    }).expect(422);
    const a = data(
      await T('post', `/complaints/${c1.id}/assign`, A.owner.H, { staffId: cook.id }).expect(200),
    );
    expect(a).toMatchObject({ status: 'in_progress', assigned_to_name: 'Fixer Fred' });
    await T('patch', `/complaints/${c1.id}`, A.owner.H, { title: 'Changed' }).expect(422);
  });

  test('status transitions: illegal ones are refused, reopen works, notes are written', async () => {
    const S = (status, note) =>
      T('post', `/complaints/${c1.id}/status`, A.owner.H, note ? { status, note } : { status });
    await S('closed').expect(422); // in_progress -> closed is not allowed
    await S('resolved').expect(422); // needs a resolution note
    const r = data(await S('resolved', 'Replaced the capacitor').expect(200));
    expect(r).toMatchObject({ status: 'resolved', resolution_note: 'Replaced the capacitor' });
    expect(r.resolved_at).toBeTruthy();
    await T('post', `/complaints/${c1.id}/cancel`, A.owner.H, { reason: 'too late now' }).expect(
      422,
    );
    const re = data(await S('in_progress', 'Still wobbling').expect(200));
    expect(re.status).toBe('in_progress');
    expect(re.resolved_at).toBeNull();
    await S('resolved', 'Tightened the mount').expect(200);
    const closed = data(await S('closed').expect(200));
    expect(closed.closed_at).toBeTruthy();
    await S('in_progress').expect(422);
    await T('post', `/complaints/${c1.id}/comments`, A.owner.H, { body: 'late note' }).expect(422);
    await T('delete', `/complaints/${c1.id}`, A.owner.H).expect(422);
    const d = data(await T('get', `/complaints/${c1.id}`, A.owner.H));
    const bodies = d.comments.map((c) => c.body);
    expect(bodies).toEqual(
      expect.arrayContaining([
        'Complaint raised',
        'Assigned to Fixer Fred (now in progress)',
        'Resolved: Replaced the capacitor',
        'Reopened: Still wobbling',
        'Closed',
      ]),
    );
  });

  test('comments are append-only; internal notes are hidden from view-only users', async () => {
    const c = data(await T('post', '/complaints', A.owner.H, base()).expect(201));
    await T('post', `/complaints/${c.id}/comments`, A.owner.H, { body: 'ok' }).expect(400);
    const pub = data(
      await T('post', `/complaints/${c.id}/comments`, A.owner.H, {
        body: 'Technician called',
      }).expect(201),
    );
    await T('post', `/complaints/${c.id}/comments`, A.owner.H, {
      body: 'Budget is tight, do not tell the student',
      isInternal: true,
    }).expect(201);
    const full = data(await T('get', `/complaints/${c.id}`, A.owner.H));
    expect(full.comments.filter((x) => x.is_internal)).toHaveLength(1);
    expect(full.comments.find((x) => x.id === pub.id).author_name).toBeTruthy();
    // no endpoint edits or deletes a comment
    await T('patch', `/complaints/${c.id}/comments/${pub.id}`, A.owner.H, { body: 'zzz' }).expect(
      404,
    );
    await T('delete', `/complaints/${c.id}/comments/${pub.id}`, A.owner.H).expect(404);
    // the database trigger refuses it as well
    await expect(
      withTenant({ organizationId: A.id, userId: A.owner.id }, (ctx) =>
        ComplaintComment.update(
          { body: 'x' },
          { where: { id: pub.id, organizationId: A.id }, transaction: ctx.transaction },
        ),
      ),
    ).rejects.toBeTruthy();
  });

  test('cancel needs a reason and the cancel right; delete only open/cancelled', async () => {
    const c = data(await T('post', '/complaints', A.owner.H, base()).expect(201));
    await T('post', `/complaints/${c.id}/cancel`, A.owner.H, { reason: 'no' }).expect(400);
    await T('post', `/complaints/${c.id}/cancel`, maint.H, { reason: 'not my job today' }).expect(
      403,
    );
    const x = data(
      await T('post', `/complaints/${c.id}/cancel`, warden.H, { reason: 'raised twice' }).expect(
        200,
      ),
    );
    expect(x).toMatchObject({ status: 'cancelled', cancel_reason: 'raised twice' });
    await T('post', `/complaints/${c.id}/status`, A.owner.H, { status: 'in_progress' }).expect(422);
    await T('delete', `/complaints/${c.id}`, warden.H).expect(403); // warden cannot delete
    await T('delete', `/complaints/${c.id}`, A.owner.H).expect(200);
    await T('get', `/complaints/${c.id}`, A.owner.H).expect(404);
  });
});

describe('maintenance requests', () => {
  let m1, cmp;
  const base = () => ({
    hostelId: hostel.id,
    title: 'Replace ceiling fan',
    category: 'electrical',
    priority: 'high',
    estimatedCost: '1850.50',
  });
  test('create with number, money and refs; rights', async () => {
    cmp = data(
      await T('post', '/complaints', A.owner.H, {
        hostelId: hostel.id,
        title: 'Fan broken',
        category: 'electrical',
      }).expect(201),
    );
    m1 = data(
      await T('post', '/maintenance', A.owner.H, {
        ...base(),
        roomId: room.id,
        complaintId: cmp.id,
        vendorName: 'Sharma Electricals',
      }).expect(201),
    );
    expect(m1).toMatchObject({
      request_no: expect.stringMatching(/^MNT\/\d{4}-\d{2}\/\d{5}$/),
      status: 'requested',
      estimated_cost: '1850.50',
      room_no: '101',
      complaint_no: cmp.ticket_no,
    });
    await T('post', '/maintenance', A.owner.H, { ...base(), estimatedCost: '10.555' }).expect(400);
    await T('post', '/maintenance', A.owner.H, { ...base(), estimatedCost: '-1' }).expect(400);
    await T('post', '/maintenance', A.owner.H, { ...base(), category: 'magic' }).expect(400);
    await T('post', '/maintenance', A.owner.H, {
      ...base(),
      complaintId: '00000000-0000-4000-8000-000000000000',
    }).expect(422);
    await T('post', '/maintenance', nobody.H, base()).expect(403);
    await T('post', '/maintenance', accountant.H, base()).expect(403); // accountant only views
    await T('post', '/maintenance', warden.H, base()).expect(201);
    const linked = data(await T('get', `/complaints/${cmp.id}`, A.owner.H));
    expect(linked.maintenance.map((x) => x.id)).toContain(m1.id);
  });

  test('list, summary, isolation', async () => {
    expect(
      data(await T('get', '/maintenance?status=requested', A.owner.H)).meta.total,
    ).toBeGreaterThanOrEqual(2);
    expect(data(await T('get', '/maintenance', accountant.H)).rows.length).toBeGreaterThanOrEqual(
      2,
    );
    const s = data(await T('get', '/maintenance/summary', A.owner.H));
    expect(s.by_status.requested).toBeGreaterThanOrEqual(2);
    expect(s).toMatchObject({ completed_actual: '0.00' });
    expect(data(await T('get', '/maintenance', B.owner.H)).rows).toHaveLength(0);
    await T('get', `/maintenance/${m1.id}`, B.owner.H).expect(404);
    await T('post', `/maintenance/${m1.id}/approve`, B.owner.H, {}).expect(404);
    await T('get', '/maintenance', nobody.H).expect(403);
  });

  test('approval flow, wrong order refused, approver rights', async () => {
    await T('post', `/maintenance/${m1.id}/start`, A.owner.H).expect(422); // not approved yet
    await T('post', `/maintenance/${m1.id}/complete`, A.owner.H, { actualCost: '1' }).expect(422);
    await T('post', `/maintenance/${m1.id}/approve`, warden.H, {}).expect(403);
    await T('post', `/maintenance/${m1.id}/approve`, maint.H, {}).expect(403);
    const up = data(
      await T('patch', `/maintenance/${m1.id}`, warden.H, { estimatedCost: '2000' }).expect(200),
    );
    expect(up.estimated_cost).toBe('2000.00');
    const ap = data(
      await T('post', `/maintenance/${m1.id}/approve`, A.owner.H, {
        scheduledOn: '2030-01-15',
        assignedToStaffId: cook.id,
      }).expect(200),
    );
    expect(ap).toMatchObject({
      status: 'approved',
      scheduled_on: '2030-01-15',
      assigned_to_name: 'Fixer Fred',
    });
    expect(ap.approved_at).toBeTruthy();
    await T('patch', `/maintenance/${m1.id}`, A.owner.H, { title: 'Nope nope' }).expect(422);
    await T('post', `/maintenance/${m1.id}/approve`, A.owner.H, {}).expect(422);
    await T('post', `/maintenance/${m1.id}/reject`, A.owner.H, {
      reason: 'changed my mind',
    }).expect(422);
  });

  test('complete records the actual cost; completed rows are immutable', async () => {
    await T('post', `/maintenance/${m1.id}/start`, maint.H).expect(200);
    await T('post', `/maintenance/${m1.id}/complete`, A.owner.H, { actualCost: '-5' }).expect(400);
    await T('post', `/maintenance/${m1.id}/complete`, A.owner.H, {}).expect(400);
    const done = data(
      await T('post', `/maintenance/${m1.id}/complete`, A.owner.H, {
        actualCost: '2210.75',
        completedOn: '2030-01-16',
      }).expect(200),
    );
    expect(done).toMatchObject({
      status: 'completed',
      actual_cost: '2210.75',
      completed_on: '2030-01-16',
    });
    for (const [p, body] of [
      ['complete', { actualCost: '1' }],
      ['cancel', { reason: 'cancel after done' }],
      ['start', undefined],
    ])
      await T('post', `/maintenance/${m1.id}/${p}`, A.owner.H, body).expect(422);
    await T('patch', `/maintenance/${m1.id}`, A.owner.H, { title: 'Edited later' }).expect(422);
    await T('delete', `/maintenance/${m1.id}`, A.owner.H).expect(422);
    const s = data(await T('get', '/maintenance/summary', A.owner.H));
    expect(s.completed_actual).toBe('2210.75');
    expect(s.completed_estimated).toBe('2000.00');
  });

  test('reject and cancel need a reason; delete only before work starts', async () => {
    const r = data(await T('post', '/maintenance', A.owner.H, base()).expect(201));
    await T('post', `/maintenance/${r.id}/reject`, A.owner.H, { reason: 'no' }).expect(400);
    const rej = data(
      await T('post', `/maintenance/${r.id}/reject`, A.owner.H, {
        reason: 'Not worth repairing',
      }).expect(200),
    );
    expect(rej).toMatchObject({ status: 'rejected', reject_reason: 'Not worth repairing' });
    await T('delete', `/maintenance/${r.id}`, warden.H).expect(403);
    await T('delete', `/maintenance/${r.id}`, A.owner.H).expect(200);
    const c = data(await T('post', '/maintenance', A.owner.H, base()).expect(201));
    await T('post', `/maintenance/${c.id}/approve`, A.owner.H, {}).expect(200);
    const x = data(
      await T('post', `/maintenance/${c.id}/cancel`, A.owner.H, {
        reason: 'vendor unavailable',
      }).expect(200),
    );
    expect(x.status).toBe('cancelled');
  });
});
