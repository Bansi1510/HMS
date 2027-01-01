'use strict';
// Demo data for Phase 15 on the "Sunrise Hostels" demo organization: 10 complaints across every status (with comment timelines)
// and 6 maintenance work orders. Goes through the real API. Idempotent (skips when complaints exist).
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
      if (await O.Complaint.findOne({ where: { organizationId: org.id } })) {
        return console.log('demo complaints already seeded: skipped');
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
        const staff = (await call('GET', `/staff?hostelId=${hostel.id}&status=active&limit=50`))
          .rows;
        const fixer = staff.find((x) => x.designation === 'maintenance') || staff[0];
        const cleaner = staff.find((x) => x.designation === 'cleaner') || staff[0];
        const rooms = (await call('GET', `/rooms?hostelId=${hostel.id}&limit=50`)).rows;
        const students = (await call('GET', '/students?limit=20')).rows;
        const room = (i) => rooms[i % Math.max(rooms.length, 1)]?.id;
        const stu = (i) => students[i % Math.max(students.length, 1)]?.id;
        const C = [
          [
            'Ceiling fan makes a loud noise',
            'electrical',
            'high',
            'Fan in the room wobbles and rattles at night.',
          ],
          [
            'Water leakage in bathroom',
            'plumbing',
            'urgent',
            'Tap is leaking and the floor stays wet.',
          ],
          ['Mess food was cold at dinner', 'mess', 'medium', 'Served cold three days in a row.'],
          [
            'Corridor lights not working',
            'electrical',
            'medium',
            'Second floor corridor is dark after 9 pm.',
          ],
          ['Room not cleaned for a week', 'cleanliness', 'low', 'Sweeping and mopping skipped.'],
          ['Loud music after 11 pm', 'noise', 'medium', 'Neighbouring room plays music at night.'],
          [
            'Main gate lock is broken',
            'security',
            'high',
            'The gate cannot be locked from inside.',
          ],
          ['Window latch broken', 'room', 'low', 'Window does not close properly.'],
          ['Hot water not available', 'plumbing', 'high', 'Geyser is not heating.'],
          ['Wrong room allotted on the board', 'room', 'low', 'Name plate shows a different room.'],
        ];
        const made = [];
        for (const [i, [title, category, priority, description]] of C.entries())
          made.push(
            await call('POST', '/complaints', {
              hostelId: hostel.id,
              title,
              category,
              priority,
              description,
              roomId: room(i),
              studentId: stu(i),
            }),
          );
        const S = (c, status, note) => call('POST', `/complaints/${c.id}/status`, { status, note });
        const A = (c, s) => call('POST', `/complaints/${c.id}/assign`, { staffId: s.id });
        const note = (c, body, isInternal = false) =>
          call('POST', `/complaints/${c.id}/comments`, { body, isInternal });
        // 0,1,2 stay open; 3 in progress; 4 resolved; 5 closed; 6 cancelled; 7 resolved then reopened; 8 in progress; 9 open
        await note(made[0], 'Student says it started after the last storm.');
        await A(made[1], fixer);
        await note(made[1], 'Plumber called, will visit tomorrow morning.');
        await note(made[1], 'Budget approval pending for the new tap set.', true);
        await A(made[3], fixer);
        await note(made[3], 'Tube lights ordered.');
        await A(made[4], cleaner);
        await S(made[4], 'resolved', 'Room cleaned and the cleaner was briefed.');
        await A(made[5], fixer);
        await S(made[5], 'resolved', 'Spoke to both rooms; they agreed to keep it down.');
        await S(made[5], 'closed');
        await call('POST', `/complaints/${made[6].id}/cancel`, {
          reason: 'Gate lock already replaced by the guard.',
        });
        await A(made[7], fixer);
        await S(made[7], 'resolved', 'Latch tightened.');
        await S(made[7], 'in_progress', 'Latch is loose again.');
        await A(made[8], fixer);
        await note(made[8], 'Geyser element needs replacing.');
        // maintenance work orders, some linked to complaints
        const M = [
          ['Replace ceiling fan', 'electrical', 'high', '1850.00', made[0], 'Sharma Electricals'],
          [
            'Fix bathroom tap and seal leak',
            'plumbing',
            'urgent',
            '1200.00',
            made[1],
            'Patil Plumbing',
          ],
          ['Replace corridor tube lights', 'electrical', 'medium', '2400.00', made[3], null],
          ['Repaint second floor walls', 'painting', 'low', '18500.00', null, 'Rangoli Painters'],
          [
            'Replace geyser heating element',
            'appliance',
            'high',
            '2600.00',
            made[8],
            'Sharma Electricals',
          ],
          ['Repair study room table', 'carpentry', 'low', '900.00', null, null],
        ];
        const wo = [];
        for (const [i, [title, category, priority, estimatedCost, c, vendorName]] of M.entries())
          wo.push(
            await call('POST', '/maintenance', {
              hostelId: hostel.id,
              title,
              category,
              priority,
              estimatedCost,
              ...(c ? { complaintId: c.id } : {}),
              ...(vendorName ? { vendorName } : {}),
              roomId: room(i + 2),
            }),
          );
        const day = (n) => daysAgo(-n);
        // 0 requested; 1 approved; 2 in progress; 3 completed; 4 completed; 5 rejected
        await call('POST', `/maintenance/${wo[1].id}/approve`, {
          scheduledOn: day(2),
          assignedToStaffId: fixer.id,
        });
        await call('POST', `/maintenance/${wo[2].id}/approve`, {
          scheduledOn: day(0),
          assignedToStaffId: fixer.id,
        });
        await call('POST', `/maintenance/${wo[2].id}/start`, {});
        for (const [k, cost] of [
          [3, '19250.00'],
          [4, '2850.50'],
        ]) {
          await call('POST', `/maintenance/${wo[k].id}/approve`, {
            scheduledOn: day(-3),
            assignedToStaffId: fixer.id,
          });
          await call('POST', `/maintenance/${wo[k].id}/start`, {});
          await call('POST', `/maintenance/${wo[k].id}/complete`, {
            actualCost: cost,
            completedOn: daysAgo(1),
          });
        }
        await call('POST', `/maintenance/${wo[5].id}/reject`, {
          reason: 'Table can be reused after a quick fix by staff.',
        });
        console.log(
          'demo complaints ready: 10 complaints (all statuses), 6 maintenance work orders',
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
