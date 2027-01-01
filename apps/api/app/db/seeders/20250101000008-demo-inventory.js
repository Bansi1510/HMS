'use strict';
// Demo data for Phase 16 on the "Sunrise Hostels" demo organization: vendors, 16 stock items (a few below minimum) with a
// stock ledger, two purchase orders and 12 assets. Goes through the real API. Idempotent (skips when items exist).
// DEV / DEMO ONLY. Run after 20250101000003-demo-hostel.
require('dotenv').config();
const crypto = require('crypto');
const { Sequelize } = require('sequelize');

const SLUG = 'sunrise-hostels';
const iso = (d) => d.toISOString().slice(0, 10);
const daysAgo = (n) => iso(new Date(Date.now() - n * 86400000));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

module.exports = {
  async up() {
    const owner = new Sequelize(process.env.MIGRATION_DATABASE_URL, {
      dialect: 'postgres',
      logging: false,
      dialectOptions: { ssl: { require: true, rejectUnauthorized: true } },
      define: {
        underscored: true,
        timestamps: true,
        createdAt: 'created_at',
        updatedAt: 'updated_at',
      },
    });
    try {
      const { buildModels } = require('../models');
      const O = buildModels(owner);
      const org = await O.Organization.findOne({ where: { slug: SLUG } });
      if (!org) return console.log('demo organization not found: run the demo-hostel seeder first');
      if (await O.InventoryItem.findOne({ where: { organizationId: org.id } })) {
        return console.log('demo inventory already seeded: skipped');
      }
      const M = require('../models');
      const { signAccess } = require('../../helpers/tokenService');
      const user = await M.User.findByPk(org.ownerUserId);
      const sid = crypto.randomUUID();
      await M.UserSession.create({
        id: sid,
        userId: user.id,
        organizationId: org.id,
        refreshHash: crypto.randomBytes(32).toString('hex'),
        refreshExpiresAt: new Date(Date.now() + 3600 * 1000),
        deviceName: 'Demo seeder',
      });
      const token = signAccess({
        userId: user.id,
        organizationId: org.id,
        sessionId: sid,
        authzVersion: org.authzVersion,
      });
      const { createApp } = require('../../app');
      const server = createApp().listen(0);
      const base = `http://127.0.0.1:${server.address().port}/api/v1`;
      let calls = 0;
      const call = async (method, path, body) => {
        if (++calls % 120 === 0) await sleep(61000); // stay under the global rate limit
        const r = await fetch(base + path, {
          method,
          headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
          body: body ? JSON.stringify(body) : undefined,
        });
        const j = await r.json().catch(() => null);
        if (!r.ok) throw new Error(`${method} ${path} -> ${r.status} ${JSON.stringify(j?.error)}`);
        return j.data;
      };
      try {
        const hostel = (await call('GET', '/hostels?limit=1')).rows[0];
        const rooms = (await call('GET', `/rooms?hostelId=${hostel.id}&limit=50`)).rows;
        const room = (i) => rooms[i % Math.max(rooms.length, 1)]?.id;
        const mk = async (name, extra = {}) => {
          try {
            return await call('POST', '/vendors', { name, ...extra });
          } catch {
            return (await call('GET', '/vendors?q=' + encodeURIComponent(name))).rows[0];
          }
        };
        const fresh = await mk('Fresh Mart Wholesale', {
          contactPerson: 'Asha Patel',
          mobile: '+919811100001',
          email: 'orders@freshmart.example',
        });
        const clean = await mk('CleanCo Supplies', {
          contactPerson: 'Ravi Shah',
          mobile: '+919811100002',
        });
        const volt = await mk('Voltage Electricals', {
          contactPerson: 'Imran Khan',
          mobile: '+919811100003',
        });
        // [code, name, category, unit, min, cost, opening stock, issued]
        const I = [
          ['GRC-RICE', 'Basmati rice', 'grocery', 'kg', 50, 78, 140, 95],
          ['GRC-ATTA', 'Wheat flour (atta)', 'grocery', 'kg', 40, 42, 90, 30],
          ['GRC-DAL', 'Toor dal', 'grocery', 'kg', 25, 125, 60, 41],
          ['GRC-OIL', 'Cooking oil', 'grocery', 'ltr', 20, 145, 45, 18],
          ['GRC-SUGR', 'Sugar', 'grocery', 'kg', 15, 46, 30, 19],
          ['GRC-TEA', 'Tea powder', 'grocery', 'kg', 5, 420, 12, 5],
          ['CLN-PHNL', 'Floor cleaner (phenyl)', 'cleaning', 'ltr', 15, 95, 40, 12],
          ['CLN-SOAP', 'Bath soap', 'cleaning', 'pcs', 60, 22, 200, 120],
          ['CLN-BROM', 'Broom', 'cleaning', 'pcs', 6, 85, 15, 6],
          ['CLN-BAGS', 'Garbage bags (pack)', 'cleaning', 'pack', 10, 160, 25, 13],
          ['ELC-BULB', 'LED bulb 9W', 'electrical', 'pcs', 20, 110, 70, 25],
          ['ELC-TUBE', 'LED tube light', 'electrical', 'pcs', 10, 260, 22, 5],
          ['PLB-TAP', 'Bib tap', 'plumbing', 'pcs', 8, 240, 18, 4],
          ['LIN-BSHT', 'Bed sheet', 'linen', 'pcs', 30, 380, 80, 10],
          ['LIN-PLLW', 'Pillow cover', 'linen', 'pcs', 30, 120, 70, 8],
          ['STN-REG', 'Register book', 'stationery', 'pcs', 6, 95, 10, 5],
        ];
        const it = [];
        for (const [code, name, category, unit, min, cost, open, used] of I) {
          const item = await call('POST', '/inventory/items', {
            hostelId: hostel.id,
            code,
            name,
            category,
            unit,
            minStock: String(min),
            unitCost: String(cost),
            openingStock: String(open),
          });
          // spread the issues over a few entries so the ledger looks lived-in
          const parts = [0.5, 0.3, 0.2].map((f) => Math.floor(used * f));
          parts[0] += used - parts.reduce((a, b) => a + b, 0);
          for (const [k, q] of parts.entries())
            if (q > 0)
              await call('POST', `/inventory/items/${item.id}/stock`, {
                type: 'out',
                quantity: String(q),
                reason: ['Kitchen', 'Housekeeping', 'Room supplies'][k],
                movedOn: daysAgo(12 - k * 4),
              });
          it.push(item);
        }
        const by = (c) => it.find((x) => x.code === c);
        // one stock count correction
        await call('POST', `/inventory/items/${by('GRC-SUGR').id}/stock`, {
          type: 'adjust',
          newStock: '10',
          reason: 'Monthly stock count',
          movedOn: daysAgo(2),
        });
        // purchase orders: one received, one approved and waiting, one draft
        const po1 = await call('POST', '/purchase-orders', {
          hostelId: hostel.id,
          vendorId: fresh.id,
          orderDate: daysAgo(6),
          expectedOn: daysAgo(4),
          lines: [
            { itemId: by('GRC-RICE').id, quantity: '100', unitCost: '80' },
            { itemId: by('GRC-DAL').id, quantity: '40', unitCost: '128' },
          ],
        });
        await call('POST', `/purchase-orders/${po1.id}/approve`);
        await call('POST', `/purchase-orders/${po1.id}/receive`, { receivedOn: daysAgo(3) });
        const po2 = await call('POST', '/purchase-orders', {
          hostelId: hostel.id,
          vendorId: clean.id,
          orderDate: daysAgo(1),
          expectedOn: daysAgo(-3),
          lines: [
            { itemId: by('CLN-SOAP').id, quantity: '150', unitCost: '21' },
            { itemId: by('CLN-PHNL').id, quantity: '30', unitCost: '92' },
          ],
        });
        await call('POST', `/purchase-orders/${po2.id}/approve`);
        await call('POST', '/purchase-orders', {
          hostelId: hostel.id,
          vendorId: volt.id,
          orderDate: daysAgo(0),
          lines: [{ itemId: by('ELC-BULB').id, quantity: '60', unitCost: '105' }],
        });
        // assets
        const A = [
          ['Ceiling fan', 'electrical', 2, 2499, 'in_use', 0],
          ['Ceiling fan', 'electrical', 3, 2499, 'in_use', 0],
          ['Study table', 'furniture', 1, 3200, 'in_use', 0],
          ['Steel cupboard', 'furniture', 2, 6800, 'in_use', 0],
          ['Water cooler', 'appliance', 0, 24500, 'in_use', 1],
          ['Refrigerator (mess)', 'kitchen', 0, 31800, 'in_use', 1],
          ['Geyser 25L', 'appliance', 4, 9800, 'under_repair', 1],
          ['Wi-Fi router', 'it', 0, 4200, 'in_use', 0],
          ['CCTV camera', 'safety', 0, 5600, 'in_use', 1],
          ['Fire extinguisher', 'safety', 0, 2300, 'in_use', 1],
          ['Spare mattress', 'bedding', -1, 4100, 'in_store', 0],
          ['Old table fan', 'electrical', -1, 1200, 'in_store', 0],
        ];
        for (const [i, [name, category, r, cost, status, war]] of A.entries()) {
          const a = await call('POST', '/assets', {
            hostelId: hostel.id,
            name,
            category,
            roomId: r >= 0 && status === 'in_use' ? room(r) : undefined,
            purchaseCost: String(cost),
            purchaseDate: daysAgo(400 + i * 20),
            warrantyUntil:
              war === 1 ? daysAgo(-40 - i * 9) : i % 4 === 0 ? daysAgo(200) : daysAgo(-300),
            vendorId: volt.id,
            serialNo: 'SN-' + (1000 + i),
            status: status === 'under_repair' ? 'in_use' : status,
          });
          if (status === 'under_repair')
            await call('POST', `/assets/${a.id}/status`, {
              status: 'under_repair',
              note: 'Heating element failed; technician called.',
            });
        }
        console.log(
          'demo inventory ready: 3 vendors, 16 items with ledger, 3 purchase orders, 12 assets',
        );
      } finally {
        server.close();
      }
    } finally {
      await owner.close();
    }
  },
  async down() {
    /* demo data is never removed by a seeder */
  },
};
