const request = require('supertest');
const Decimal = require('decimal.js');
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
const ymd = (d) => d.toISOString().slice(0, 10);
const now = new Date();
const prev = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
const PERIOD = ymd(prev).slice(0, 7);
const DIM = new Date(Date.UTC(prev.getUTCFullYear(), prev.getUTCMonth() + 1, 0)).getUTCDate();
const day = (n) => `${PERIOD}-${String(n).padStart(2, '0')}`;
let A, B, hostel, hostelB, nobody, warden, accountant;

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
  A = await createOrg('StaffA');
  B = await createOrg('StaffB');
  hostel = await mkHostel(A, 'SA');
  hostelB = await mkHostel(B, 'SB');
  nobody = await addUser(A.id, { name: 'No rights' });
  warden = await addUser(A.id, { name: 'Warden', roleCode: 'warden' });
  accountant = await addUser(A.id, { name: 'Accountant', roleCode: 'accountant' });
}, 150000);
afterAll(async () => {
  await cleanup();
  await sequelize.close();
}, 90000);

describe('staff & payroll', () => {
  let cook, guard, shift;
  test('shifts: create, duplicate, same times, edit, rights', async () => {
    shift = data(
      await T('post', '/staff/shifts', A.owner.H, {
        hostelId: hostel.id,
        name: 'Morning',
        startTime: '06:00',
        endTime: '14:00',
      }).expect(201),
    );
    expect(shift).toMatchObject({ start_time: '06:00', end_time: '14:00', is_active: true });
    await T('post', '/staff/shifts', A.owner.H, {
      hostelId: hostel.id,
      name: 'MORNING',
      startTime: '07:00',
      endTime: '15:00',
    }).expect(409);
    await T('post', '/staff/shifts', A.owner.H, {
      hostelId: hostel.id,
      name: 'Same',
      startTime: '07:00',
      endTime: '07:00',
    }).expect(422);
    await T('post', '/staff/shifts', A.owner.H, {
      hostelId: hostel.id,
      name: 'Bad',
      startTime: '25:00',
      endTime: '07:00',
    }).expect(400);
    const up = data(
      await T('patch', `/staff/shifts/${shift.id}`, A.owner.H, { endTime: '15:00' }).expect(200),
    );
    expect(up.end_time).toBe('15:00');
    expect(data(await T('get', '/staff/shifts', B.owner.H)).rows).toHaveLength(0);
    await T('patch', `/staff/shifts/${shift.id}`, B.owner.H, { name: 'xx' }).expect(404);
    await T('get', '/staff/shifts', nobody.H).expect(403);
    await T('post', '/staff/shifts', warden.H, {
      hostelId: hostel.id,
      name: 'Night',
      startTime: '20:00',
      endTime: '06:00',
    }).expect(403); // warden may only view shifts
    expect(data(await T('get', '/staff/shifts', warden.H)).rows).toHaveLength(1);
  });

  test('staff: create, validation, duplicate code, edit, isolation, rights', async () => {
    cook = data(
      await T('post', '/staff', A.owner.H, {
        hostelId: hostel.id,
        fullName: 'Ramu Cook',
        designation: 'cook',
        joiningDate: '2020-01-01',
        baseSalary: '15500.50',
        shiftId: shift.id,
        mobile: '9876500001',
      }).expect(201),
    );
    expect(cook).toMatchObject({
      employee_code: expect.stringMatching(/^EMP-\d{4}$/),
      base_salary: '15500.50',
      status: 'active',
      shift_name: 'Morning',
    });
    guard = data(
      await T('post', '/staff', A.owner.H, {
        hostelId: hostel.id,
        employeeCode: 'G-1',
        fullName: 'Shyam Guard',
        designation: 'security',
        joiningDate: '2020-01-01',
        baseSalary: 12000,
      }).expect(201),
    );
    await T('post', '/staff', A.owner.H, {
      hostelId: hostel.id,
      employeeCode: 'g-1',
      fullName: 'Dup',
      designation: 'cook',
      joiningDate: '2020-01-01',
      baseSalary: 1,
    }).expect(409);
    await T('post', '/staff', A.owner.H, {
      hostelId: hostel.id,
      fullName: 'Bad pay',
      designation: 'cook',
      joiningDate: '2020-01-01',
      baseSalary: 10.555,
    }).expect(400);
    await T('post', '/staff', A.owner.H, {
      hostelId: hostel.id,
      fullName: 'Bad role',
      designation: 'king',
      joiningDate: '2020-01-01',
      baseSalary: 1,
    }).expect(400);
    await T('post', '/staff', A.owner.H, {
      hostelId: hostel.id,
      fullName: 'Inject',
      designation: 'cook',
      joiningDate: '2020-01-01',
      baseSalary: 1,
      organizationId: B.id,
    }).expect(400);
    await T('post', '/staff', A.owner.H, {
      hostelId: hostelB.id,
      fullName: 'Other org hostel',
      designation: 'cook',
      joiningDate: '2020-01-01',
      baseSalary: 1,
    }).expect(422);
    await T('post', '/staff', A.owner.H, {
      hostelId: hostel.id,
      fullName: 'Bad shift',
      designation: 'cook',
      joiningDate: '2020-01-01',
      baseSalary: 1,
      shiftId: '00000000-0000-4000-8000-000000000000',
    }).expect(422);
    const up = data(
      await T('patch', `/staff/${cook.id}`, A.owner.H, { baseSalary: 18000, mobile: null }).expect(
        200,
      ),
    );
    expect(up).toMatchObject({ base_salary: '18000.00', mobile: null });
    cook.base = '18000.00';
    expect(data(await T('get', '/staff?q=ramu', A.owner.H)).rows).toHaveLength(1);
    expect(data(await T('get', '/staff', B.owner.H)).rows).toHaveLength(0);
    await T('patch', `/staff/${cook.id}`, B.owner.H, { fullName: 'xx' }).expect(404);
    await T('get', '/staff', nobody.H).expect(403);
    expect(data(await T('get', '/staff', warden.H)).rows).toHaveLength(2);
    await T('patch', `/staff/${cook.id}`, warden.H, { fullName: 'Nope' }).expect(403);
    await T('delete', `/staff/${guard.id}`, warden.H).expect(403);
    await T('delete', `/staff/${shift.id}`.replace('/staff/', '/staff/shifts/'), A.owner.H).expect(
      422,
    ); // a cook is still assigned
  });

  test('attendance: roster, future date, upsert, unknown staff, summary', async () => {
    const roster = data(
      await T('get', `/staff/attendance/roster?hostelId=${hostel.id}&date=${day(1)}`, A.owner.H),
    );
    expect(roster.rows).toHaveLength(2);
    expect(roster.totals.unmarked).toBe(2);
    const tomorrow = ymd(new Date(Date.now() + 2 * 86400000));
    await T('post', '/staff/attendance/mark', A.owner.H, {
      hostelId: hostel.id,
      date: tomorrow,
      entries: [{ staffId: cook.id, status: 'present' }],
    }).expect(422);
    await T('post', '/staff/attendance/mark', A.owner.H, {
      hostelId: hostel.id,
      date: day(1),
      entries: [{ staffId: '00000000-0000-4000-8000-000000000000', status: 'present' }],
    }).expect(422);
    const first = data(
      await T('post', '/staff/attendance/mark', A.owner.H, {
        hostelId: hostel.id,
        date: day(1),
        entries: [
          { staffId: cook.id, status: 'present', checkIn: '06:05', checkOut: '14:00' },
          { staffId: guard.id, status: 'absent', remarks: 'Sick' },
        ],
      }).expect(200),
    );
    expect(first).toMatchObject({ added: 2, changed: 0 });
    // marking again updates instead of duplicating
    const again = data(
      await T('post', '/staff/attendance/mark', A.owner.H, {
        hostelId: hostel.id,
        date: day(1),
        entries: [
          { staffId: cook.id, status: 'present', checkIn: '06:05', checkOut: '14:00' },
          { staffId: guard.id, status: 'half_day' },
        ],
      }).expect(200),
    );
    expect(again).toMatchObject({ added: 0, changed: 1 });
    await T('post', '/staff/attendance/mark', A.owner.H, {
      hostelId: hostel.id,
      date: day(2),
      entries: [
        { staffId: cook.id, status: 'half_day' },
        { staffId: guard.id, status: 'leave' },
      ],
    }).expect(200);
    await T('post', '/staff/attendance/mark', A.owner.H, {
      hostelId: hostel.id,
      date: day(3),
      entries: [{ staffId: cook.id, status: 'absent' }],
    }).expect(200);
    const r2 = data(
      await T('get', `/staff/attendance/roster?hostelId=${hostel.id}&date=${day(1)}`, A.owner.H),
    );
    expect(r2.rows.find((x) => x.staff_id === cook.id)).toMatchObject({
      status: 'present',
      check_in: '06:05',
    });
    const sum = data(
      await T('get', `/staff/attendance/summary?hostelId=${hostel.id}&month=${PERIOD}`, A.owner.H),
    );
    const c = sum.rows.find((x) => x.staff_id === cook.id);
    expect(c).toMatchObject({ present: 1, half_day: 1, absent: 1, paid_days: 1.5 });
    const g = sum.rows.find((x) => x.staff_id === guard.id);
    expect(g.paid_days).toBe(1.5); // half day + paid leave
    await T('get', `/staff/attendance/roster?hostelId=${hostel.id}`, nobody.H).expect(403);
    await T('get', `/staff/attendance/roster?hostelId=${hostelB.id}`, A.owner.H).expect(422);
    await T(
      'get',
      `/staff/attendance/summary?hostelId=${hostel.id}&month=2026-13`,
      A.owner.H,
    ).expect(400);
    // warden may mark; a plain re-mark that changes a row also needs edit, which a warden has
    await T('post', '/staff/attendance/mark', warden.H, {
      hostelId: hostel.id,
      date: day(4),
      entries: [{ staffId: cook.id, status: 'present' }],
    }).expect(200);
  });

  describe('salary', () => {
    let slip, guardSlip;
    test('generate builds drafts from attendance with exact decimal maths', async () => {
      await T('post', '/staff/salary/generate', warden.H, {
        hostelId: hostel.id,
        period: PERIOD,
      }).expect(403);
      await T('post', '/staff/salary/generate', A.owner.H, {
        hostelId: hostel.id,
        period: ymd(new Date(Date.now() + 40 * 86400000)).slice(0, 7),
      }).expect(422);
      const g = data(
        await T('post', '/staff/salary/generate', accountant.H, {
          hostelId: hostel.id,
          period: PERIOD,
        }).expect(201),
      );
      expect(g).toMatchObject({ created: 2, skipped: 0 });
      expect(
        data(
          await T('post', '/staff/salary/generate', A.owner.H, {
            hostelId: hostel.id,
            period: PERIOD,
          }).expect(201),
        ),
      ).toMatchObject({ created: 0, skipped: 2 });
      const rows = data(await T('get', `/staff/salary?period=${PERIOD}`, A.owner.H)).rows;
      slip = rows.find((r) => r.staff_id === cook.id);
      guardSlip = rows.find((r) => r.staff_id === guard.id);
      // cook: 1 present + 1 half day (+ day 4 by the warden = 2.5 paid days), base 18000.00
      const expected = new Decimal(18000).mul(2.5).div(DIM).toDecimalPlaces(2).toFixed(2);
      expect(slip).toMatchObject({
        status: 'draft',
        base_salary: '18000.00',
        working_days: DIM,
        present_days: '2.5',
        net_amount: expected,
        staff_name: 'Ramu Cook',
      });
      expect(guardSlip.present_days).toBe('1.5');
    });
    test('draft edit: allowances / deductions recalc the net, never go negative', async () => {
      const edited = data(
        await T('patch', `/staff/salary/${slip.id}`, accountant.H, {
          allowances: '500.25',
          deductions: 100,
        }).expect(200),
      );
      const base = new Decimal(18000).mul(2.5).div(DIM).toDecimalPlaces(2);
      expect(edited.net_amount).toBe(base.plus('500.25').minus(100).toFixed(2));
      await T('patch', `/staff/salary/${slip.id}`, A.owner.H, { deductions: 9999999 }).expect(422);
      await T('patch', `/staff/salary/${slip.id}`, A.owner.H, { netAmount: 1 }).expect(400);
      slip = edited;
    });
    test('approve -> pay, locked month, immutability, tenant isolation', async () => {
      await T('post', `/staff/salary/${slip.id}/approve`, B.owner.H).expect(404);
      await T('post', `/staff/salary/${slip.id}/pay`, accountant.H, { mode: 'cash' }).expect(422); // not approved yet
      await T('post', `/staff/salary/${slip.id}/approve`, warden.H).expect(403);
      const ap = data(
        await T('post', `/staff/salary/${slip.id}/approve`, accountant.H).expect(200),
      );
      expect(ap.status).toBe('approved');
      await T('patch', `/staff/salary/${slip.id}`, A.owner.H, { allowances: 1 }).expect(422);
      // the month is locked for attendance edits once a slip is approved
      await T('post', '/staff/attendance/mark', A.owner.H, {
        hostelId: hostel.id,
        date: day(5),
        entries: [{ staffId: guard.id, status: 'present' }],
      }).expect(422);
      await T('post', `/staff/salary/${slip.id}/pay`, accountant.H, { mode: 'barter' }).expect(400);
      const paid = data(
        await T('post', `/staff/salary/${slip.id}/pay`, accountant.H, {
          mode: 'upi',
          reference: 'UTR123',
        }).expect(200),
      );
      expect(paid).toMatchObject({ status: 'paid', payment_mode: 'upi', reference: 'UTR123' });
      expect(paid.paid_at).toBeTruthy();
      await T('post', `/staff/salary/${slip.id}/pay`, accountant.H, { mode: 'cash' }).expect(422);
      await T('patch', `/staff/salary/${slip.id}`, A.owner.H, { deductions: 0 }).expect(422);
      await T('post', `/staff/salary/${slip.id}/cancel`, A.owner.H, {
        reason: 'Changed mind',
      }).expect(422);
      await T('post', `/staff/salary/${slip.id}/approve`, A.owner.H).expect(422);
      const list = data(await T('get', `/staff/salary?status=paid`, A.owner.H));
      expect(list.totals.paid).toBe(new Decimal(paid.net_amount).toFixed(2));
      expect(data(await T('get', '/staff/salary', B.owner.H)).rows).toHaveLength(0);
      await T('get', '/staff/salary', nobody.H).expect(403);
    });
    test('cancel a draft needs a reason; reversal of a paid slip keeps the row', async () => {
      await T('post', `/staff/salary/${guardSlip.id}/cancel`, A.owner.H, { reason: 'x' }).expect(
        400,
      );
      const c = data(
        await T('post', `/staff/salary/${guardSlip.id}/cancel`, A.owner.H, {
          reason: 'Entered by mistake',
        }).expect(200),
      );
      expect(c).toMatchObject({ status: 'cancelled', reason: 'Entered by mistake' });
      await T('post', `/staff/salary/${slip.id}/reverse`, warden.H, {
        reason: 'Wrong amount',
      }).expect(403);
      await T('post', `/staff/salary/${slip.id}/reverse`, A.owner.H, { reason: 'no' }).expect(400);
      const r = data(
        await T('post', `/staff/salary/${slip.id}/reverse`, A.owner.H, {
          reason: 'Paid to wrong account',
        }).expect(200),
      );
      expect(r).toMatchObject({ status: 'reversed', reason: 'Paid to wrong account' });
      await T('post', `/staff/salary/${slip.id}/reverse`, A.owner.H, {
        reason: 'Second reversal',
      }).expect(422);
      // reversed + cancelled slips free the month, so drafts can be generated again for both
      expect(
        data(
          await T('post', '/staff/salary/generate', A.owner.H, {
            hostelId: hostel.id,
            period: PERIOD,
          }).expect(201),
        ),
      ).toMatchObject({ created: 2 });
      const all = data(await T('get', `/staff/salary?period=${PERIOD}&limit=100`, A.owner.H)).rows;
      expect(all).toHaveLength(4);
      expect(all.filter((x) => x.status === 'reversed')).toHaveLength(1);
    });
    test('a staff member with salary records cannot be deleted', async () => {
      await T('delete', `/staff/${cook.id}`, A.owner.H).expect(422);
      await T('patch', `/staff/${cook.id}`, A.owner.H, { status: 'left' }).expect(200);
      const noSlip = data(
        await T('post', '/staff', A.owner.H, {
          hostelId: hostel.id,
          fullName: 'Temp',
          designation: 'cleaner',
          joiningDate: '2024-01-01',
          baseSalary: 0,
        }).expect(201),
      );
      await T('delete', `/staff/${noSlip.id}`, A.owner.H).expect(200);
    });
  });
});
