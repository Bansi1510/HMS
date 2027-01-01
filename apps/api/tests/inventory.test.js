const request = require('supertest');
const { createApp } = require('../app/app');
const { sequelize, StockMovement, AssetHistory } = require('../app/db/models');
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
let A, B, hostel, hostelB, room, cook, nobody, warden, accountant, maint;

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
  A = await createOrg('InvA');
  B = await createOrg('InvB');
  hostel = await mkHostel(A, 'IA');
  hostelB = await mkHostel(B, 'IB');
  const H = A.owner.H;
  const b = data(await T('post', '/buildings', H, { hostelId: hostel.id, code: 'B', name: 'B' }));
  const fl = data(await T('post', '/floors', H, { buildingId: b.id, floorNo: 1, name: 'F' }));
  const rt = data(await T('post', '/room-types', H, { name: 'Two', capacity: 2, baseRent: 1000 }));
  room = data(await T('post', '/rooms', H, { floorId: fl.id, roomTypeId: rt.id, roomNo: '101' }));
  cook = data(
    await T('post', '/staff', H, {
      hostelId: hostel.id,
      fullName: 'Store Sam',
      designation: 'other',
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

const item = (o = {}) => ({
  hostelId: hostel.id,
  name: 'Rice',
  unit: 'kg',
  category: 'grocery',
  ...o,
});

describe('inventory items and stock', () => {
  let rice;
  test('create: code, opening stock, validation, duplicates, rights', async () => {
    rice = data(
      await T(
        'post',
        '/inventory/items',
        A.owner.H,
        item({
          code: 'RICE-1',
          minStock: '10',
          unitCost: '55.50',
          openingStock: '20',
        }),
      ).expect(201),
    );
    expect(rice).toMatchObject({
      code: 'RICE-1',
      current_stock: '20.000',
      min_stock: '10.000',
      unit_cost: '55.50',
      stock_value: '1110.00',
      is_low: false,
    });
    const auto = data(
      await T('post', '/inventory/items', A.owner.H, item({ name: 'Dal' })).expect(201),
    );
    expect(auto.code).toMatch(/^ITM\/\d{4}-\d{2}\/\d{5}$/);
    expect(auto.current_stock).toBe('0.000');
    await T('post', '/inventory/items', A.owner.H, item({ code: 'rice-1' })).expect(409);
    await T('post', '/inventory/items', A.owner.H, item({ code: 'x y' })).expect(400);
    await T('post', '/inventory/items', A.owner.H, item({ name: 'x' })).expect(400);
    await T('post', '/inventory/items', A.owner.H, item({ minStock: '-1' })).expect(400);
    await T('post', '/inventory/items', A.owner.H, item({ unitCost: '1.234' })).expect(400);
    await T('post', '/inventory/items', A.owner.H, item({ category: 'cars' })).expect(400);
    await T('post', '/inventory/items', A.owner.H, item({ hostelId: hostelB.id })).expect(422);
    await T('post', '/inventory/items', nobody.H, item()).expect(403);
    await T('post', '/inventory/items', accountant.H, item({ code: 'ACC-1' })).expect(403);
    await T('post', '/inventory/items', warden.H, item({ code: 'WAR-1' })).expect(201);
  });

  test('stock in / out / adjust write a ledger and never go negative', async () => {
    const H = A.owner.H;
    const s1 = data(
      await T('post', `/inventory/items/${rice.id}/stock`, H, {
        type: 'in',
        quantity: '5.5',
        unitCost: '60',
        reference: 'GRN-1',
      }).expect(201),
    );
    expect(s1.item.current_stock).toBe('25.500');
    expect(s1.item.unit_cost).toBe('60.00');
    expect(s1.movement).toMatchObject({ type: 'in', quantity: '5.500', balance_after: '25.500' });
    const s2 = data(
      await T('post', `/inventory/items/${rice.id}/stock`, H, {
        type: 'out',
        quantity: '15.5',
        reason: 'Kitchen',
      }).expect(201),
    );
    expect(s2.item.current_stock).toBe('10.000');
    expect(s2.item.is_low).toBe(true); // 10 <= min 10
    expect(s2.movement.quantity).toBe('-15.500');
    const over = await T('post', `/inventory/items/${rice.id}/stock`, H, {
      type: 'out',
      quantity: '10.001',
    }).expect(422);
    expect(over.body.error.message).toMatch(/Not enough stock/);
    await T('post', `/inventory/items/${rice.id}/stock`, H, { type: 'out', quantity: '0' }).expect(
      400,
    );
    await T('post', `/inventory/items/${rice.id}/stock`, H, {
      type: 'out',
      quantity: '1.0005',
    }).expect(400);
    await T('post', `/inventory/items/${rice.id}/stock`, H, {
      type: 'adjust',
      newStock: '8',
    }).expect(400); // reason required
    const adj = data(
      await T('post', `/inventory/items/${rice.id}/stock`, H, {
        type: 'adjust',
        newStock: '8',
        reason: 'Stock count',
      }).expect(201),
    );
    expect(adj.movement).toMatchObject({
      type: 'adjust',
      quantity: '-2.000',
      balance_after: '8.000',
    });
    await T('post', `/inventory/items/${rice.id}/stock`, H, {
      type: 'adjust',
      newStock: '8',
      reason: 'Same again',
    }).expect(422);
    const led = data(await T('get', `/inventory/movements?itemId=${rice.id}`, H));
    expect(led.meta.total).toBe(4); // opening + in + out + adjust
    expect(led.rows[0]).toMatchObject({ item_code: 'RICE-1', unit: 'kg' });
    expect(
      data(await T('get', `/inventory/movements?itemId=${rice.id}&type=out`, H)).rows,
    ).toHaveLength(1);
  });

  test('rights: in needs add, out needs edit, reversal needs delete', async () => {
    const path = `/inventory/items/${rice.id}/stock`;
    await T('post', path, nobody.H, { type: 'in', quantity: '1' }).expect(403);
    await T('post', path, accountant.H, { type: 'in', quantity: '1' }).expect(403);
    await T('post', path, accountant.H, { type: 'out', quantity: '1' }).expect(403);
    await T('post', path, warden.H, { type: 'in', quantity: '1' }).expect(201);
    await T('post', path, maint.H, { type: 'in', quantity: '1' }).expect(403); // view + edit only
    await T('post', path, maint.H, { type: 'out', quantity: '1' }).expect(201);
    const mv = data(await T('get', `/inventory/movements?itemId=${rice.id}&limit=1`, maint.H))
      .rows[0];
    await T('post', `/inventory/movements/${mv.id}/reverse`, maint.H, {
      reason: 'mistake entry',
    }).expect(403);
    await T('post', `/inventory/movements/${mv.id}/reverse`, warden.H, {
      reason: 'mistake entry',
    }).expect(403);
  });

  test('the ledger is immutable and corrected only by reversals', async () => {
    const H = A.owner.H;
    const one = data(
      await T('post', '/inventory/items', H, item({ code: 'REV-1', openingStock: '0' })).expect(
        201,
      ),
    );
    const inn = data(
      await T('post', `/inventory/items/${one.id}/stock`, H, { type: 'in', quantity: '10' }).expect(
        201,
      ),
    ).movement;
    await expect(
      withTenant({ organizationId: A.id, userId: A.owner.userId }, (ctx) =>
        StockMovement.update(
          { quantity: '99' },
          { where: { id: inn.id }, transaction: ctx.transaction },
        ),
      ),
    ).rejects.toThrow();
    await expect(
      withTenant({ organizationId: A.id, userId: A.owner.userId }, (ctx) =>
        StockMovement.destroy({ where: { id: inn.id }, transaction: ctx.transaction }),
      ),
    ).rejects.toThrow();
    // use some stock: reversing the receipt would now push stock below zero
    await T('post', `/inventory/items/${one.id}/stock`, H, { type: 'out', quantity: '4' }).expect(
      201,
    );
    await T('post', `/inventory/movements/${inn.id}/reverse`, H, {
      reason: 'wrong receipt',
    }).expect(422);
    await T('post', `/inventory/items/${one.id}/stock`, H, { type: 'in', quantity: '4' }).expect(
      201,
    );
    const rev = data(
      await T('post', `/inventory/movements/${inn.id}/reverse`, H, {
        reason: 'wrong receipt',
      }).expect(201),
    );
    expect(rev).toMatchObject({
      type: 'reversal',
      quantity: '-10.000',
      reverses_movement_id: inn.id,
    });
    await T('post', `/inventory/movements/${inn.id}/reverse`, H, { reason: 'again please' }).expect(
      409,
    );
    await T('post', `/inventory/movements/${rev.id}/reverse`, H, {
      reason: 'undo the undo',
    }).expect(422);
    expect(data(await T('get', `/inventory/items/${one.id}`, H)).current_stock).toBe('0.000');
    await T('post', `/inventory/movements/${inn.id}/reverse`, H, { reason: 'x' }).expect(400);
    // an item with history cannot be deleted
    const del = await T('delete', `/inventory/items/${one.id}`, H).expect(409);
    expect(del.body.error.message).toMatch(/inactive/);
    const fresh = data(await T('post', '/inventory/items', H, item({ code: 'DEL-1' })).expect(201));
    await T('delete', `/inventory/items/${fresh.id}`, H).expect(200);
    await T('get', `/inventory/items/${fresh.id}`, H).expect(404);
  });

  test('parallel stock-outs cannot oversell', async () => {
    const H = A.owner.H;
    const it = data(
      await T('post', '/inventory/items', H, item({ code: 'RACE-1', openingStock: '5' })).expect(
        201,
      ),
    );
    const res = await Promise.all(
      Array.from({ length: 9 }, () =>
        T('post', `/inventory/items/${it.id}/stock`, H, { type: 'out', quantity: '1' }),
      ),
    );
    const ok = res.filter((r) => r.status === 201).length;
    expect(ok).toBe(5);
    expect(res.filter((r) => r.status === 422)).toHaveLength(4);
    expect(data(await T('get', `/inventory/items/${it.id}`, H)).current_stock).toBe('0.000');
  });

  test('inactive items refuse movements; filters and summary', async () => {
    const H = A.owner.H;
    const it = data(
      await T('post', '/inventory/items', H, item({ code: 'OFF-1', openingStock: '3' })).expect(
        201,
      ),
    );
    await T('patch', `/inventory/items/${it.id}`, H, { isActive: false }).expect(200);
    await T('post', `/inventory/items/${it.id}/stock`, H, { type: 'out', quantity: '1' }).expect(
      422,
    );
    await T('patch', `/inventory/items/${it.id}`, H, {}).expect(400);
    await T('patch', `/inventory/items/${it.id}`, H, { currentStock: '99' }).expect(400); // stock only moves via the ledger
    expect(
      data(await T('get', '/inventory/items?lowStock=1', H)).rows.map((r) => r.code),
    ).toContain('RICE-1');
    expect(data(await T('get', '/inventory/items?q=dal', H)).rows).toHaveLength(1);
    expect(
      data(await T('get', '/inventory/items?category=grocery&active=1', H)).meta.total,
    ).toBeGreaterThan(1);
    const sum = data(await T('get', '/inventory/items/summary', H));
    expect(sum.low_stock).toBeGreaterThanOrEqual(1);
    expect(sum.out_of_stock).toBeGreaterThanOrEqual(1);
    expect(sum.low_items.map((r) => r.code)).toContain('RICE-1');
    expect(Number(sum.stock_value)).toBeGreaterThan(0);
  });

  test('another organization sees and changes nothing', async () => {
    const HB = B.owner.H;
    await T('get', `/inventory/items/${rice.id}`, HB).expect(404);
    await T('patch', `/inventory/items/${rice.id}`, HB, { name: 'Hacked' }).expect(404);
    await T('post', `/inventory/items/${rice.id}/stock`, HB, { type: 'in', quantity: '1' }).expect(
      404,
    );
    expect(data(await T('get', '/inventory/items', HB)).meta.total).toBe(0);
    expect(data(await T('get', '/inventory/movements', HB)).meta.total).toBe(0);
    const mv = data(await T('get', `/inventory/movements?itemId=${rice.id}&limit=1`, A.owner.H))
      .rows[0];
    await T('post', `/inventory/movements/${mv.id}/reverse`, HB, { reason: 'not yours!' }).expect(
      404,
    );
  });
});

describe('vendors and purchase orders', () => {
  let vendor, po, it1, it2;
  test('vendors: CRUD, validation, duplicates, rights', async () => {
    const H = A.owner.H;
    vendor = data(
      await T('post', '/vendors', H, {
        name: 'Fresh Mart',
        mobile: '+919812345678',
        email: 'fresh@example.com',
      }).expect(201),
    );
    await T('post', '/vendors', H, { name: 'fresh mart' }).expect(409);
    await T('post', '/vendors', H, { name: 'Bad Phone', mobile: 'abc' }).expect(400);
    await T('post', '/vendors', H, { name: 'Bad Mail', email: 'nope' }).expect(400);
    await T('post', '/vendors', nobody.H, { name: 'Sneaky' }).expect(403);
    await T('post', '/vendors', warden.H, { name: 'Sneaky' }).expect(403);
    await T('get', '/vendors', warden.H).expect(200);
    await T('get', '/vendors', accountant.H).expect(200);
    await T('patch', `/vendors/${vendor.id}`, H, { contactPerson: 'Asha' }).expect(200);
    expect(data(await T('get', '/vendors?q=asha', H)).rows).toHaveLength(1);
    await T('get', `/vendors/${vendor.id}`, B.owner.H).expect(404);
    expect(data(await T('get', '/vendors', B.owner.H)).meta.total).toBe(0);
  });

  test('purchase order: draft -> approve -> receive books stock-in rows', async () => {
    const H = A.owner.H;
    it1 = data(
      await T(
        'post',
        '/inventory/items',
        H,
        item({ code: 'PO-1', name: 'Soap', unit: 'pcs' }),
      ).expect(201),
    );
    it2 = data(
      await T(
        'post',
        '/inventory/items',
        H,
        item({ code: 'PO-2', name: 'Phenyl', unit: 'ltr' }),
      ).expect(201),
    );
    const body = {
      hostelId: hostel.id,
      vendorId: vendor.id,
      lines: [
        { itemId: it1.id, quantity: '100', unitCost: '12.50' },
        { itemId: it2.id, quantity: '7.5', unitCost: '80.33' },
      ],
    };
    po = data(await T('post', '/purchase-orders', H, body).expect(201));
    expect(po).toMatchObject({
      po_no: expect.stringMatching(/^PO\/\d{4}-\d{2}\/\d{5}$/),
      status: 'draft',
      total_amount: '1852.48', // 1250.00 + 602.475 -> 602.48
    });
    expect(po.lines).toHaveLength(2);
    await T('post', '/purchase-orders', H, { ...body, lines: [] }).expect(400);
    await T('post', '/purchase-orders', H, {
      ...body,
      lines: [body.lines[0], body.lines[0]],
    }).expect(422);
    await T('post', '/purchase-orders', H, { ...body, vendorId: B.id }).expect(422);
    await T('post', '/purchase-orders', H, { ...body, hostelId: hostelB.id }).expect(422);
    await T('post', '/purchase-orders', accountant.H, body).expect(403);
    await T('post', '/purchase-orders', nobody.H, body).expect(403);
    // draft can be edited, lines replaced
    const up = data(
      await T('patch', `/purchase-orders/${po.id}`, H, {
        lines: [{ itemId: it1.id, quantity: '100', unitCost: '12.50' }, body.lines[1]],
        notes: 'urgent',
      }).expect(200),
    );
    expect(up.notes).toBe('urgent');
    await T('post', `/purchase-orders/${po.id}/receive`, H, {}).expect(422); // not approved yet
    await T('post', `/purchase-orders/${po.id}/approve`, warden.H).expect(403);
    await T('post', `/purchase-orders/${po.id}/approve`, H).expect(200);
    await T('patch', `/purchase-orders/${po.id}`, H, { notes: 'late' }).expect(422);
    await T('post', `/purchase-orders/${po.id}/cancel`, H, { reason: 'no' }).expect(400);
    const rec = data(await T('post', `/purchase-orders/${po.id}/receive`, H, {}).expect(200));
    expect(rec.status).toBe('received');
    await T('post', `/purchase-orders/${po.id}/receive`, H, {}).expect(422); // only once
    await T('post', `/purchase-orders/${po.id}/cancel`, H, { reason: 'too late now' }).expect(422);
    await T('delete', `/purchase-orders/${po.id}`, H).expect(422);
    expect(data(await T('get', `/inventory/items/${it1.id}`, H))).toMatchObject({
      current_stock: '100.000',
      unit_cost: '12.50',
    });
    expect(data(await T('get', `/inventory/items/${it2.id}`, H)).current_stock).toBe('7.500');
    const moves = data(await T('get', `/inventory/movements?itemId=${it1.id}`, H)).rows;
    expect(moves[0]).toMatchObject({ type: 'in', reference: po.po_no, purchase_order_id: po.id });
    // a received receipt can still be corrected through the ledger
    await T('post', `/inventory/movements/${moves[0].id}/reverse`, H, {
      reason: 'supplier short-shipped',
    }).expect(201);
    await T('get', `/purchase-orders/${po.id}`, B.owner.H).expect(404);
    const sum = data(await T('get', '/purchase-orders/summary', H));
    expect(sum.by_status.received).toBe(1);
    expect(sum.received_amount).toBe('1852.48');
  });

  test('cancel, delete, vendor in use', async () => {
    const H = A.owner.H;
    const p = data(
      await T('post', '/purchase-orders', H, {
        hostelId: hostel.id,
        vendorId: vendor.id,
        lines: [{ itemId: it1.id, quantity: '1', unitCost: '1' }],
      }).expect(201),
    );
    await T('post', `/purchase-orders/${p.id}/cancel`, H, { reason: 'changed my mind' }).expect(
      200,
    );
    await T('delete', `/purchase-orders/${p.id}`, H).expect(200);
    await T('get', `/purchase-orders/${p.id}`, H).expect(404);
    await T('delete', `/vendors/${vendor.id}`, H).expect(409); // still referenced by the received order
    await T('patch', `/vendors/${vendor.id}`, H, { isActive: false }).expect(200);
    await T('post', '/purchase-orders', H, {
      hostelId: hostel.id,
      vendorId: vendor.id,
      lines: [{ itemId: it1.id, quantity: '1', unitCost: '1' }],
    }).expect(422); // inactive vendor
    const lone = data(await T('post', '/vendors', H, { name: 'Unused Ltd' }).expect(201));
    await T('delete', `/vendors/${lone.id}`, H).expect(200);
  });
});

describe('assets', () => {
  let fan;
  const base = () => ({ hostelId: hostel.id, name: 'Ceiling fan', category: 'electrical' });
  test('create: tag, refs, validation, rights', async () => {
    const H = A.owner.H;
    fan = data(
      await T('post', '/assets', H, {
        ...base(),
        roomId: room.id,
        purchaseCost: '2499.99',
        purchaseDate: '2025-01-10',
        warrantyUntil: '2099-01-01',
        serialNo: 'SN-1',
      }).expect(201),
    );
    expect(fan).toMatchObject({
      asset_tag: expect.stringMatching(/^AST\/\d{4}-\d{2}\/\d{5}$/),
      status: 'in_use',
      room_no: '101',
      purchase_cost: '2499.99',
      warranty_state: 'valid',
    });
    const tagged = data(
      await T('post', '/assets', H, { ...base(), assetTag: 'FAN-9' }).expect(201),
    );
    expect(tagged.asset_tag).toBe('FAN-9');
    await T('post', '/assets', H, { ...base(), assetTag: 'fan-9' }).expect(409);
    await T('post', '/assets', H, { ...base(), name: 'x' }).expect(400);
    await T('post', '/assets', H, { ...base(), status: 'disposed' }).expect(400);
    await T('post', '/assets', H, { ...base(), purchaseCost: '-5' }).expect(400);
    await T('post', '/assets', H, { ...base(), hostelId: hostelB.id }).expect(422);
    await T('post', '/assets', H, {
      ...base(),
      roomId: '00000000-0000-4000-8000-000000000000',
    }).expect(422);
    await T('post', '/assets', H, { ...base(), assignedStaffId: cook.id }).expect(201);
    await T('post', '/assets', nobody.H, base()).expect(403);
    await T('post', '/assets', accountant.H, base()).expect(403);
    await T('post', '/assets', warden.H, base()).expect(403); // warden may only view assets
  });

  test('status flow, history, immutability once disposed', async () => {
    const H = A.owner.H;
    const path = `/assets/${fan.id}/status`;
    await T('post', path, H, { status: 'in_use' }).expect(422); // already
    await T('post', path, H, { status: 'under_repair' }).expect(422); // note needed
    const rep = data(
      await T('post', path, H, { status: 'under_repair', note: 'Motor humming' }).expect(200),
    );
    expect(rep.status).toBe('under_repair');
    const store = data(
      await T('post', path, H, { status: 'in_store', note: 'Back in store' }).expect(200),
    );
    expect(store).toMatchObject({ status: 'in_store', room_id: null });
    await T('post', path, maint.H, { status: 'in_use' }).expect(403);
    await T('get', `/assets/${fan.id}`, maint.H).expect(200);
    const moved = data(await T('post', path, H, { status: 'in_use', roomId: room.id }).expect(200));
    expect(moved.room_no).toBe('101');
    const hist = data(await T('get', `/assets/${fan.id}/history`, H));
    expect(hist.map((h) => h.event)).toEqual(['status', 'status', 'status', 'registered']);
    await expect(
      withTenant({ organizationId: A.id, userId: A.owner.userId }, (ctx) =>
        AssetHistory.update(
          { note: 'edited' },
          { where: { assetId: fan.id }, transaction: ctx.transaction },
        ),
      ),
    ).rejects.toThrow();
    await T('patch', `/assets/${fan.id}`, H, { name: 'Ceiling fan 48in', roomId: null }).expect(
      200,
    );
    await T('patch', `/assets/${fan.id}`, H, { assetTag: 'NEW-1' }).expect(400); // tag is permanent
    await T('post', path, H, { status: 'disposed', note: 'Scrapped' }).expect(200);
    await T('patch', `/assets/${fan.id}`, H, { name: 'Zombie' }).expect(422);
    await T('post', path, H, { status: 'in_use' }).expect(422);
  });

  test('filters, summary and isolation', async () => {
    const H = A.owner.H;
    expect(data(await T('get', '/assets?status=disposed', H)).rows.map((r) => r.id)).toEqual([
      fan.id,
    ]);
    expect(data(await T('get', '/assets?q=fan-9', H)).rows).toHaveLength(1);
    await T('post', '/assets', H, {
      ...base(),
      name: 'Old heater',
      warrantyUntil: '2020-01-01',
      purchaseCost: '1000',
    }).expect(201);
    expect(data(await T('get', '/assets?warranty=expired', H)).rows.map((r) => r.name)).toContain(
      'Old heater',
    );
    const sum = data(await T('get', '/assets/summary', H));
    expect(sum.by_status.disposed).toBe(1);
    expect(sum.warranty_expired).toBeGreaterThanOrEqual(1);
    expect(Number(sum.total_cost)).toBeGreaterThan(0);
    await T('get', `/assets/${fan.id}`, B.owner.H).expect(404);
    await T('post', `/assets/${fan.id}/status`, B.owner.H, { status: 'in_use' }).expect(404);
    expect(data(await T('get', '/assets', B.owner.H)).meta.total).toBe(0);
    const other = data(await T('post', '/assets', H, { ...base(), name: 'Temp lamp' }).expect(201));
    await T('delete', `/assets/${other.id}`, H).expect(200);
    await T('get', `/assets/${other.id}`, H).expect(404);
  });
});
