'use strict';
// Demo data for Phase 13 on the "Sunrise Hostels" demo organization: mess plans, a weekly menu, subscriptions,
// five days of meal attendance and a visitor register. Goes through the real API. Idempotent (skips when plans exist).
// DEV / DEMO ONLY. Run after 20250101000003-demo-hostel.
require('dotenv').config();
const crypto = require('crypto');
const { Sequelize } = require('sequelize');

const SLUG = 'sunrise-hostels';
const iso = (d) => d.toISOString().slice(0, 10);
const daysAgo = (n) => iso(new Date(Date.now() - n * 86400000));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const MENU = {
  breakfast: [
    'Poha, tea',
    'Idli sambar',
    'Aloo paratha, curd',
    'Upma, banana',
    'Masala dosa',
    'Puri bhaji',
    'Chole bhature',
  ],
  lunch: [
    'Dal, rice, roti, sabzi',
    'Rajma chawal, salad',
    'Kadhi, rice, roti',
    'Chole, rice, roti',
    'Dal tadka, jeera rice',
    'Paneer, roti, rice',
    'Veg pulao, raita',
  ],
  snacks: [
    'Tea, biscuits',
    'Samosa, tea',
    'Sandwich',
    'Bhel',
    'Pakoda, tea',
    'Fruit chaat',
    'Cake, tea',
  ],
  dinner: [
    'Mix veg, roti, dal',
    'Egg curry / paneer, rice',
    'Aloo gobi, roti, dal',
    'Dal fry, rice, roti',
    'Veg biryani, raita',
    'Kofta, roti',
    'Khichdi, kadhi',
  ],
};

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
      if (await O.MessPlan.findOne({ where: { organizationId: org.id } })) {
        return console.log('demo mess data already seeded: skipped');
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
        const mk = (name, price, o = {}) =>
          call('POST', '/mess/plans', { hostelId: hostel.id, name, monthlyPrice: price, ...o });
        const full = await mk('Full board', 3200, {
          hasSnacks: true,
          description: 'Breakfast, lunch, snacks and dinner',
        });
        const std = await mk('Standard', 2800, { description: 'Breakfast, lunch and dinner' });
        const lunchDinner = await mk('Lunch & dinner', 2000, { hasBreakfast: false });
        await mk('Lunch only', 1100, { hasBreakfast: false, hasDinner: false });
        const entries = [];
        for (let d = 0; d < 7; d++)
          for (const m of Object.keys(MENU))
            entries.push({ dayOfWeek: d, meal: m, items: MENU[m][d] });
        await call('PUT', '/mess/menu', { hostelId: hostel.id, entries });

        const students = (await call('GET', '/students?status=active&limit=100')).rows;
        const plans = [full, std, std, lunchDinner];
        const subscribed = [];
        for (const [i, s] of students.entries()) {
          if (i >= 22) break; // the rest eat outside
          const p = plans[i % plans.length];
          const sub = await call('POST', '/mess/subscriptions', {
            studentId: s.id,
            planId: p.id,
            fromDate: daysAgo(30),
          });
          subscribed.push({ s, p, sub });
        }
        await call('PATCH', `/mess/subscriptions/${subscribed[5].sub.id}`, { status: 'paused' });
        const flag = {
          breakfast: 'has_breakfast',
          lunch: 'has_lunch',
          snacks: 'has_snacks',
          dinner: 'has_dinner',
        };
        for (let back = 4; back >= 0; back--) {
          for (const meal of Object.keys(flag)) {
            const entries2 = subscribed
              .filter((x, i) => i !== 5 && x.p[flag[meal]])
              .map((x, i) => ({
                studentId: x.s.id,
                taken: (i * 7 + back * 3 + meal.length) % 10 < 8,
              }))
              .filter((e) => e.taken);
            if (!entries2.length) continue;
            await call('POST', '/mess/attendance/mark', {
              hostelId: hostel.id,
              date: daysAgo(back),
              meal,
              entries: entries2,
            });
          }
        }

        const V = [
          ['Suresh Sharma', 'Father', '9822011101', 'Monthly visit', 'aadhaar', '482910374651'],
          ['Meena Patel', 'Mother', '9822011102', 'Brought food', 'aadhaar', '711930284617'],
          [
            'Anil Verma',
            'Uncle',
            '9822011103',
            'Admission paperwork',
            'driving_licence',
            'MH1220190045123',
          ],
          ['Pooja Gupta', 'Sister', '9822011104', 'Exam stationery', 'voter_id', 'XYZ1234567'],
          ['Ravi Singh', 'Friend', '9822011105', 'Project discussion', null, null],
          ['Latha Reddy', 'Mother', '9822011106', 'Festival visit', 'aadhaar', '635218497320'],
        ];
        const made = [];
        for (const [i, [name, rel, phone, purpose, idt, idn]] of V.entries())
          made.push(
            await call('POST', '/visitors', {
              studentId: students[i].id,
              visitorName: name,
              relation: rel,
              phone,
              purpose,
              ...(idt ? { idProofType: idt, idProofNo: idn } : {}),
            }),
          );
        await call('POST', `/visitors/${made[0].id}/approve`, {});
        await call('POST', `/visitors/${made[0].id}/check-in`);
        await call('POST', `/visitors/${made[0].id}/check-out`);
        await call('POST', `/visitors/${made[1].id}/approve`, {});
        await call('POST', `/visitors/${made[1].id}/check-in`);
        await call('POST', `/visitors/${made[2].id}/approve`, {});
        await call('POST', `/visitors/${made[4].id}/reject`, { note: 'Not on the approved list' });
        console.log(
          'demo mess & visitors ready: 4 plans, weekly menu, 22 subscriptions, 5 days of meals, 6 visitors',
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
