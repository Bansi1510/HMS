'use strict';
// Demo data for Phase 14 on the "Sunrise Hostels" demo organization: 8 staff, 2 shifts, attendance for the previous and current
// month, a paid previous-month payroll and current-month draft slips. Goes through the real API. Idempotent (skips when staff exist).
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
      if (await O.StaffMember.findOne({ where: { organizationId: org.id } })) {
        return console.log('demo staff data already seeded: skipped');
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
        const morning = await call('POST', '/staff/shifts', {
          hostelId: hostel.id,
          name: 'Morning',
          startTime: '06:00',
          endTime: '14:00',
        });
        const evening = await call('POST', '/staff/shifts', {
          hostelId: hostel.id,
          name: 'Evening',
          startTime: '14:00',
          endTime: '22:00',
        });
        const P = [
          ['Ramesh Patil', 'warden', 28000, morning, '9822100001'],
          ['Sunita Kamble', 'cook', 16500, morning, '9822100002'],
          ['Mohan Yadav', 'cook', 16000, evening, '9822100003'],
          ['Raju Shinde', 'security', 14000, morning, '9822100004'],
          ['Dilip More', 'security', 14000, evening, '9822100005'],
          ['Kavita Jadhav', 'cleaner', 11000, morning, '9822100006'],
          ['Anita Deshmukh', 'accountant', 24000, morning, '9822100007'],
          ['Vijay Pawar', 'maintenance', 15500, evening, '9822100008'],
        ];
        const staff = [];
        for (const [name, designation, baseSalary, shift, mobile] of P)
          staff.push(
            await call('POST', '/staff', {
              hostelId: hostel.id,
              fullName: name,
              designation,
              baseSalary: String(baseSalary),
              shiftId: shift.id,
              mobile,
              joiningDate: '2025-04-01',
            }),
          );
        // attendance: the whole previous month and the current month up to yesterday-ish
        const now = new Date();
        const first = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
        const STAT = [
          'present',
          'present',
          'present',
          'present',
          'present',
          'half_day',
          'leave',
          'absent',
        ];
        const todayYmd = iso(now);
        for (let d = new Date(first); iso(d) <= todayYmd; d = new Date(d.getTime() + 86400000)) {
          const dow = d.getUTCDay();
          const date = iso(d);
          await call('POST', '/staff/attendance/mark', {
            hostelId: hostel.id,
            date,
            entries: staff.map((s, i) => {
              const k = (d.getUTCDate() * 3 + i * 5) % 17;
              const status = dow === 0 && i % 2 ? 'leave' : k > 13 ? STAT[5 + (k % 3)] : 'present';
              const present = status === 'present' || status === 'half_day';
              return {
                staffId: s.id,
                status,
                ...(present
                  ? {
                      checkIn: i % 3 === 2 ? '14:05' : '06:03',
                      checkOut: i % 3 === 2 ? '22:00' : '14:00',
                    }
                  : {}),
              };
            }),
          });
        }
        // payroll for the previous month: generate -> approve all -> pay all but the last one
        const period = iso(first).slice(0, 7);
        await call('POST', '/staff/salary/generate', { hostelId: hostel.id, period });
        const slips = (await call('GET', `/staff/salary?period=${period}&limit=100`)).rows;
        for (const [i, s] of slips.entries()) {
          if (i === 1) await call('PATCH', `/staff/salary/${s.id}`, { allowances: '500.00' });
          if (i === 2) await call('PATCH', `/staff/salary/${s.id}`, { deductions: '250.00' });
          await call('POST', `/staff/salary/${s.id}/approve`);
          if (i < slips.length - 1)
            await call('POST', `/staff/salary/${s.id}/pay`, {
              mode: i % 2 ? 'upi' : 'bank',
              reference: `SAL-${period}-${String(i + 1).padStart(2, '0')}`,
            });
        }
        // current month: draft slips from the attendance so far
        await call('POST', '/staff/salary/generate', {
          hostelId: hostel.id,
          period: iso(now).slice(0, 7),
        });
        console.log(
          `demo staff ready: ${staff.length} staff, 2 shifts, attendance since ${iso(first)}, ${period} payroll paid (one approved), current month drafts`,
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
