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
let A, B, W, G;
let seq = 0;
const phone = () => '+9161' + String(Date.now()).slice(-6) + String(++seq).padStart(2, '0');
const sql = (org, q) =>
  withTenant({ organizationId: org.id, userId: org.owner.user.id }, (ctx) =>
    sequelize.query(q, { transaction: ctx.transaction }),
  );
const student = async (o, extra = {}) =>
  data(
    await T('post', '/students', o.owner.H, {
      fullName: 'S' + ++seq,
      gender: 'male',
      dob: '2004-01-01',
      mobile: phone(),
      ...extra,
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
  return { hostel, rt, room, beds };
}
const allocated = async (o, s, bed) => {
  await T('post', '/allocations', o.owner.H, { studentId: s.id, bedId: bed.id }).expect(201);
};
let s1, s2, g1;
beforeAll(async () => {
  A = await createOrg('OrgA');
  B = await createOrg('OrgB');
  W = await site(A, 'FW');
  G = await site(A, 'FG');
  await site(B, 'FB');
  s1 = await student(A);
  s2 = await student(A);
  g1 = await student(A);
  await allocated(A, s1, W.beds[0]);
  await allocated(A, s2, W.beds[1]);
  await allocated(A, g1, G.beds[0]);
}, 150000);
afterAll(async () => {
  await cleanup();
  await sequelize.close();
}, 90000);

describe('categories and structures', () => {
  test('category CRUD; names are unique per organization; delete blocked while used', async () => {
    const c = data(await T('post', '/fees/categories', A.owner.H, { name: 'Mess' }).expect(201));
    expect(c).toMatchObject({ name: 'Mess', kind: 'recurring', status: 'active' });
    await T('post', '/fees/categories', A.owner.H, { name: 'mess' }).expect(409);
    await T('post', '/fees/categories', A.owner.H, { name: 'x', organization_id: B.id }).expect(
      400,
    );
    expect(
      data(
        await T('patch', `/fees/categories/${c.id}`, A.owner.H, {
          kind: 'recurring',
          name: 'Mess fee',
        }),
      ).name,
    ).toBe('Mess fee');
    const st = data(
      await T('post', '/fees/structures', A.owner.H, {
        categoryId: c.id,
        hostelId: W.hostel.id,
        amount: 500,
      }).expect(201),
    );
    expect(st).toMatchObject({ amount: '500.00', frequency: 'monthly', category_name: 'Mess fee' });
    await T('delete', `/fees/categories/${c.id}`, A.owner.H).expect(409);
    await T('post', '/fees/structures', A.owner.H, { categoryId: B.id, amount: 1 }).expect(422);
  });
});

describe('invoices', () => {
  let inv;
  test('monthly run bills rent + structures per student, and is idempotent', async () => {
    const r = data(
      await T('post', '/fees/invoices/generate', A.owner.H, {
        hostelId: W.hostel.id,
        period: '2026-01',
        dueDate: '2026-01-10',
      }).expect(200),
    );
    expect(r).toMatchObject({ created: 2, skipped: 0, billed: '8000.00' });
    const again = data(
      await T('post', '/fees/invoices/generate', A.owner.H, {
        hostelId: W.hostel.id,
        period: '2026-01',
        dueDate: '2026-01-10',
      }).expect(200),
    );
    expect(again).toMatchObject({ created: 0, skipped: 2 });
    await T('post', '/fees/invoices/generate', A.owner.H, {
      hostelId: W.hostel.id,
      period: '2026-13',
      dueDate: '2026-01-10',
    }).expect(400);
    const list = data(await T('get', `/fees/invoices?studentId=${s1.id}`, A.owner.H));
    expect(list.rows).toHaveLength(1);
    inv = data(await T('get', `/fees/invoices/${list.rows[0].id}`, A.owner.H));
    expect(inv).toMatchObject({
      total: '4000.00',
      paid_amount: '0.00',
      balance: '4000.00',
      status: 'open',
      kind: 'rent',
      overdue: true,
    });
    expect(inv.invoice_no).toMatch(/^INV\/\d{4}-\d{2}\/\d{5}$/);
    expect(inv.lines.map((l) => l.amount).sort()).toEqual(['3500.00', '500.00']);
  });
  test('a fine is billed on a manual invoice; cancelling reopens the fine', async () => {
    const f = data(
      await T('post', '/fees/fines', A.owner.H, {
        studentId: g1.id,
        amount: 200,
        reason: 'Late entry',
      }).expect(201),
    );
    expect(f.status).toBe('open');
    const m = data(
      await T('post', '/fees/invoices', A.owner.H, {
        studentId: g1.id,
        dueDate: '2099-01-01',
        includeOpenFines: true,
        lines: [{ description: 'Laundry', amount: 150.5 }],
      }).expect(201),
    );
    expect(m.total).toBe('350.50');
    expect(m.lines).toHaveLength(2);
    expect(data(await T('get', `/fees/fines?studentId=${g1.id}`, A.owner.H)).rows[0].status).toBe(
      'invoiced',
    );
    await T('post', `/fees/fines/${f.id}/waive`, A.owner.H, {
      reason: 'Already billed one',
    }).expect(422);
    await T('post', `/fees/invoices/${m.id}/cancel`, A.owner.H, { reason: 'x' }).expect(400);
    const c = data(
      await T('post', `/fees/invoices/${m.id}/cancel`, A.owner.H, {
        reason: 'Issued by mistake',
      }).expect(200),
    );
    expect(c.status).toBe('cancelled');
    expect(data(await T('get', `/fees/fines?studentId=${g1.id}`, A.owner.H)).rows[0].status).toBe(
      'open',
    );
    await T('post', `/fees/invoices/${m.id}/cancel`, A.owner.H, { reason: 'Again please' }).expect(
      409,
    );
  });
  test('rejects empty/zero invoices and unknown students', async () => {
    await T('post', '/fees/invoices', A.owner.H, {
      studentId: s1.id,
      dueDate: '2099-01-01',
      lines: [],
    }).expect(400);
    await T('post', '/fees/invoices', A.owner.H, {
      studentId: s1.id,
      dueDate: '2099-01-01',
      lines: [{ description: 'Zero', amount: 0 }],
    }).expect(400);
    await T('post', '/fees/invoices', A.owner.H, {
      studentId: B.id,
      dueDate: '2099-01-01',
      lines: [{ description: 'X', amount: 5 }],
    }).expect(400);
  });
});

describe('payments and refunds', () => {
  let inv;
  let pay;
  beforeAll(async () => {
    inv = data(await T('get', `/fees/invoices?studentId=${s1.id}`, A.owner.H)).rows[0];
  });
  test('partial payment, over-collection refused, then settled', async () => {
    pay = data(
      await T('post', '/fees/payments', A.owner.H, {
        studentId: s1.id,
        amount: 1500.1,
        mode: 'cash',
      }).expect(201),
    );
    expect(pay.receipt_no).toMatch(/^RCT\/\d{4}-\d{2}\/\d{5}$/);
    expect(pay.allocations).toHaveLength(1);
    let cur = data(await T('get', `/fees/invoices/${inv.id}`, A.owner.H));
    expect(cur).toMatchObject({ status: 'partial', paid_amount: '1500.10', balance: '2499.90' });
    const over = await T('post', '/fees/payments', A.owner.H, {
      studentId: s1.id,
      amount: 2499.91,
      mode: 'upi',
    });
    expect(over.status).toBe(422);
    await T('post', '/fees/payments', A.owner.H, {
      studentId: s1.id,
      amount: 0,
      mode: 'cash',
    }).expect(400);
    await T('post', '/fees/payments', A.owner.H, {
      studentId: s1.id,
      amount: 5,
      mode: 'bitcoin',
    }).expect(400);
    data(
      await T('post', '/fees/payments', A.owner.H, {
        studentId: s1.id,
        amount: 2499.9,
        mode: 'upi',
        reference: 'UTR1',
      }).expect(201),
    );
    cur = data(await T('get', `/fees/invoices/${inv.id}`, A.owner.H));
    expect(cur).toMatchObject({ status: 'paid', paid_amount: '4000.00', balance: '0.00' });
    await T('post', '/fees/payments', A.owner.H, {
      studentId: s1.id,
      amount: 1,
      mode: 'cash',
    }).expect(422); // nothing outstanding
  });
  test('a payment pays the oldest invoice first and spills into the next', async () => {
    const x = data(
      await T('post', '/fees/invoices', A.owner.H, {
        studentId: s2.id,
        dueDate: '2026-03-01',
        lines: [{ description: 'Extra', amount: 300 }],
      }).expect(201),
    );
    const rent = data(await T('get', `/fees/invoices?studentId=${s2.id}&period=2026-01`, A.owner.H))
      .rows[0];
    const p = data(
      await T('post', '/fees/payments', A.owner.H, {
        studentId: s2.id,
        amount: 4100,
        mode: 'bank',
      }).expect(201),
    );
    expect(p.allocations.map((a) => a.amount)).toEqual(['4000.00', '100.00']);
    expect(data(await T('get', `/fees/invoices/${rent.id}`, A.owner.H)).status).toBe('paid');
    expect(data(await T('get', `/fees/invoices/${x.id}`, A.owner.H))).toMatchObject({
      status: 'partial',
      balance: '200.00',
    });
  });
  test('refund reopens the invoice, is capped, and an invoice with payments cannot be cancelled', async () => {
    await T('post', `/fees/invoices/${inv.id}/cancel`, A.owner.H, {
      reason: 'Trying to cancel paid',
    }).expect(422);
    const r = data(
      await T('post', `/fees/payments/${pay.id}/refund`, A.owner.H, {
        amount: 1000,
        reason: 'Wrong amount taken',
      }).expect(201),
    );
    expect(r).toMatchObject({ kind: 'refund', amount: '1000.00', refund_of_id: pay.id });
    expect(r.receipt_no).toMatch(/^RFD\//);
    expect(data(await T('get', `/fees/invoices/${inv.id}`, A.owner.H))).toMatchObject({
      status: 'partial',
      paid_amount: '3000.00',
    });
    await T('post', `/fees/payments/${pay.id}/refund`, A.owner.H, {
      amount: 500.2,
      reason: 'More than is left',
    }).expect(422); // 1500.10 - 1000 = 500.10
    await T('post', `/fees/payments/${pay.id}/refund`, A.owner.H, {
      amount: 500.1,
      reason: 'The rest of it',
    }).expect(201);
    await T('post', `/fees/payments/${r.id}/refund`, A.owner.H, {
      amount: 1,
      reason: 'Refund of a refund',
    }).expect(422);
    expect(data(await T('get', `/fees/payments/${pay.id}`, A.owner.H)).refunded).toBe('1500.10');
  });
  test('the money ledger is append-only for the application role', async () => {
    await expect(
      sql(A, "UPDATE fee_payments SET amount = 1 WHERE kind = 'payment'"),
    ).rejects.toThrow();
    await expect(sql(A, 'DELETE FROM fee_payment_allocations')).rejects.toThrow();
    await expect(sql(A, 'UPDATE fee_invoices SET total = 1')).rejects.toThrow();
    await expect(sql(A, 'DELETE FROM fee_invoices')).rejects.toThrow();
  });
});

describe('expenses and ledger', () => {
  let acc;
  beforeAll(async () => {
    acc = await addUser(A.id, { type: 'staff', roleCode: 'accountant' });
  }, 60000);
  test('maker-checker: you cannot decide your own expense; reject needs a note; decided is final', async () => {
    const e = data(
      await T('post', '/expenses', acc.H, {
        category: 'Repairs',
        title: 'Plumber',
        amount: 750.25,
        expenseDate: '2026-01-15',
        vendor: 'Ravi',
      }).expect(201),
    );
    expect(e.status).toBe('pending');
    await T('post', `/expenses/${e.id}/approve`, acc.H, {}).expect(403);
    await T('post', `/expenses/${e.id}/reject`, A.owner.H, { note: 'no' }).expect(400);
    expect(
      data(await T('post', `/expenses/${e.id}/approve`, A.owner.H, { note: 'ok' }).expect(200))
        .status,
    ).toBe('approved');
    await T('patch', `/expenses/${e.id}`, acc.H, { amount: 1 }).expect(422);
    await T('delete', `/expenses/${e.id}`, A.owner.H).expect(422);
    await T('post', `/expenses/${e.id}/reject`, A.owner.H, { note: 'Changed my mind' }).expect(422);
    const e2 = data(
      await T('post', '/expenses', A.owner.H, {
        category: 'Power',
        title: 'Bill',
        amount: 100,
        expenseDate: '2026-01-20',
      }).expect(201),
    );
    expect(
      data(
        await T('post', `/expenses/${e2.id}/reject`, A.owner.H, { note: 'Duplicate bill' }).expect(
          200,
        ),
      ).status,
    ).toBe('rejected');
  });
  test('ledger = collected - refunded - approved expenses (exact)', async () => {
    const l = data(await T('get', '/finance/ledger', A.owner.H).expect(200));
    expect(l.summary).toEqual({
      collected: '8100.00',
      refunded: '1500.10',
      expenses: '750.25',
      net: '5849.65',
    });
    expect(l.entries.some((x) => x.type === 'expense')).toBe(true);
    const part = data(await T('get', `/finance/ledger?hostelId=${G.hostel.id}`, A.owner.H));
    expect(part.summary.collected).toBe('0.00');
  });
});

describe('scope, permissions, isolation', () => {
  test('no rights → 403 everywhere', async () => {
    const plain = await addUser(A.id, { type: 'staff' });
    for (const p of [
      '/fees/categories',
      '/fees/structures',
      '/fees/invoices',
      '/fees/payments',
      '/fees/fines',
      '/expenses',
      '/finance/ledger',
    ])
      await T('get', p, plain.H).expect(403);
  }, 60000);
  test('a hostel-scoped accountant sees and collects only for their hostel', async () => {
    const role = data(await T('get', '/rbac/roles', A.owner.H)).find(
      (r) => r.code === 'accountant',
    );
    const scoped = await addUser(A.id, { type: 'staff' });
    await T('post', `/rbac/members/${scoped.member.id}/roles`, A.owner.H, {
      roleId: role.id,
      hostelId: G.hostel.id,
    }).expect(201);
    await T('post', '/fees/invoices', A.owner.H, {
      studentId: g1.id,
      dueDate: '2099-01-01',
      lines: [{ description: 'Mess', amount: 100 }],
    }).expect(201);
    const rows = data(await T('get', '/fees/invoices?limit=100', scoped.H)).rows;
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((r) => r.hostel_id === G.hostel.id)).toBe(true);
    await T('post', '/fees/payments', scoped.H, {
      studentId: g1.id,
      amount: 50,
      mode: 'cash',
    }).expect(201);
    await T('post', '/fees/payments', scoped.H, {
      studentId: s2.id,
      amount: 50,
      mode: 'cash',
    }).expect(403);
    await T('post', '/fees/invoices/generate', scoped.H, {
      hostelId: W.hostel.id,
      period: '2026-02',
      dueDate: '2026-02-10',
    }).expect(403);
    const wInv = data(await T('get', `/fees/invoices?studentId=${s1.id}`, A.owner.H)).rows[0];
    await T('get', `/fees/invoices/${wInv.id}`, scoped.H).expect(403);
    const led = data(await T('get', '/finance/ledger', scoped.H));
    expect(led.entries.every((e) => e.hostel_name === 'Hostel FG' || e.hostel_name === null)).toBe(
      true,
    );
  }, 90000);
  test('another organization sees none of it', async () => {
    const inv = data(await T('get', `/fees/invoices?studentId=${s1.id}`, A.owner.H)).rows[0];
    await T('get', `/fees/invoices/${inv.id}`, B.owner.H).expect(404);
    expect(data(await T('get', '/fees/invoices', B.owner.H)).rows).toHaveLength(0);
    expect(data(await T('get', '/finance/ledger', B.owner.H)).summary.collected).toBe('0.00');
    await T('post', '/fees/payments', B.owner.H, {
      studentId: s1.id,
      amount: 10,
      mode: 'cash',
    }).expect(404);
  });
});
