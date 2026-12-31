'use strict';
// Demo data: one complete, realistic hostel ("Sunrise Residency") so every screen has something to show.
// It goes through the real API (same validation, numbering, allocation, invoice and ledger rules as production), so the data
// is consistent. Idempotent: does nothing when the demo organization already exists. DEV / DEMO ONLY; never run in production.
//   Sign in:  username  sunrise.owner   password  Sunrise@Hostel2026   (organization owner)
require('dotenv').config();
const crypto = require('crypto');
const { Sequelize } = require('sequelize');
const pw = require('../../../utils/lib/password');

const SLUG = 'sunrise-hostels';
const OWNER = {
  username: 'sunrise.owner',
  password: 'Sunrise@Hostel2026',
  mobile: '+919800000001',
};
const iso = (d) => d.toISOString().slice(0, 10);
const daysAgo = (n) => iso(new Date(Date.now() - n * 86400000));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const FIRST_M = [
  'Aarav',
  'Vihaan',
  'Arjun',
  'Rohan',
  'Kabir',
  'Aditya',
  'Ishaan',
  'Karan',
  'Rahul',
  'Siddharth',
  'Manav',
  'Yash',
  'Dev',
  'Harsh',
  'Nikhil',
  'Pranav',
  'Varun',
  'Tushar',
  'Mohit',
  'Ankit',
  'Saurabh',
  'Rishi',
  'Nitin',
  'Kunal',
  'Akash',
  'Parth',
  'Jay',
  'Om',
];
const LAST = [
  'Sharma',
  'Patel',
  'Verma',
  'Gupta',
  'Singh',
  'Reddy',
  'Nair',
  'Iyer',
  'Mehta',
  'Joshi',
  'Kulkarni',
  'Desai',
  'Chopra',
  'Bose',
  'Das',
  'Pillai',
  'Yadav',
  'Mishra',
  'Shah',
  'Jain',
  'Rao',
  'Kapoor',
  'Malhotra',
  'Bhatt',
  'Naidu',
  'Tiwari',
  'Saxena',
  'Agarwal',
];
const COURSES = [
  ['B.Tech Computer Science', 'Pune Institute of Technology'],
  ['B.Tech Mechanical', 'Pune Institute of Technology'],
  ['B.Com', 'Modern College of Commerce'],
  ['BBA', 'Symbiosis School of Management'],
  ['MBBS', 'Government Medical College'],
  ['B.Sc Physics', 'Fergusson College'],
  ['M.Tech Electronics', 'College of Engineering'],
  ['BCA', 'MIT ADT University'],
];
const CITIES = [
  ['Nashik', 'Maharashtra'],
  ['Nagpur', 'Maharashtra'],
  ['Indore', 'Madhya Pradesh'],
  ['Surat', 'Gujarat'],
  ['Kolhapur', 'Maharashtra'],
  ['Jaipur', 'Rajasthan'],
  ['Hyderabad', 'Telangana'],
  ['Belagavi', 'Karnataka'],
];
const BLOOD = ['A+', 'B+', 'O+', 'AB+', 'O-', 'B-', 'A-'];

module.exports = {
  async up(qi) {
    // Owner-role connection with the app's naming rules (plans & subscriptions are not writable by tenants).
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
    const { buildModels } = require('../models');
    const O = buildModels(owner);
    if (await O.Organization.findOne({ where: { slug: SLUG }, paranoid: false })) {
      console.log('demo hostel already seeded: skipped');
      return;
    }
    const plan = await O.Plan.findOne({ where: { code: 'premium' } });
    if (!plan) throw new Error('Run the default-plans seeder first');

    // ---- the organization, its owner and system roles (through the app connection, like registration does) ----
    const M = require('../models');
    const { withTenant } = require('../tenant');
    const { signAccess } = require('../../helpers/tokenService');
    const { provisionSystemRoles } = require('../../routes_controller/rbac/rbac.provision');
    const orgId = crypto.randomUUID();
    const user = await M.User.create({
      mobile: OWNER.mobile,
      name: 'Ramesh Kulkarni',
      username: OWNER.username,
      passwordHash: pw.hash(OWNER.password),
      mustChangePassword: false,
    });
    let membership;
    await withTenant({ organizationId: orgId, userId: user.id }, async (ctx) => {
      const t = { transaction: ctx.transaction };
      await M.Organization.create(
        { id: orgId, name: 'Sunrise Hostels', slug: SLUG, status: 'active', ownerUserId: user.id },
        t,
      );
      await provisionSystemRoles(ctx);
      membership = await M.OrganizationMember.create(
        { organizationId: orgId, userId: user.id, memberType: 'owner' },
        t,
      );
      const role = await M.Role.findOne({
        where: { organizationId: orgId, code: 'organization_owner' },
        ...t,
      });
      await M.UserRole.create(
        {
          organizationId: orgId,
          membershipId: membership.id,
          roleId: role.id,
          assignedBy: user.id,
        },
        t,
      );
    });
    await O.OrganizationSubscription.create({
      organizationId: orgId,
      planId: plan.id,
      status: 'active',
      billingCycle: 'yearly',
      currentPeriodStart: new Date(Date.now() - 20 * 86400000),
      currentPeriodEnd: new Date(Date.now() + 345 * 86400000),
    });
    await O.Organization.increment('authzVersion', { where: { id: orgId } });
    const sid = crypto.randomUUID();
    await M.UserSession.create({
      id: sid,
      userId: user.id,
      organizationId: orgId,
      refreshHash: crypto.randomBytes(32).toString('hex'),
      refreshExpiresAt: new Date(Date.now() + 3600 * 1000),
      deviceName: 'Demo seeder',
    });
    const org = await O.Organization.findByPk(orgId);
    const token = signAccess({
      userId: user.id,
      organizationId: orgId,
      sessionId: sid,
      authzVersion: org.authzVersion,
    });

    // ---- everything else goes through the API as the owner ----
    const { createApp } = require('../../app');
    const server = createApp().listen(0);
    const base = `http://127.0.0.1:${server.address().port}/api/v1`;
    let calls = 0;
    const call = async (method, path, body, expect = [200, 201]) => {
      if (++calls % 120 === 0) await sleep(61000); // stay under the global rate limit
      const r = await fetch(base + path, {
        method,
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: body ? JSON.stringify(body) : undefined,
      });
      const j = await r.json().catch(() => ({}));
      if (!expect.includes(r.status))
        throw new Error(
          `${method} ${path} -> ${r.status} ${JSON.stringify(j.error || j).slice(0, 300)}`,
        );
      return j.data;
    };
    const post = (p, b, e) => call('POST', p, b, e);
    try {
      const branch = await post('/organizations/branches', {
        code: 'PUNE',
        name: 'Pune Campus Road',
      });
      const hostel = await post('/hostels', {
        branchId: branch.id,
        code: 'SRB',
        name: 'Sunrise Residency (Boys)',
        type: 'boys',
        address: '14, University Road, Ganeshkhind, Pune 411007',
        phone: '9800000010',
        email: 'sunrise.residency@example.com',
      });
      const facilityDefs = [
        ['Wi-Fi', 'both', 'wifi'],
        ['Hot water', 'both', 'droplet'],
        ['Laundry', 'hostel', 'shirt'],
        ['Gym', 'hostel', 'dumbbell'],
        ['Study hall', 'hostel', 'book'],
        ['CCTV security', 'hostel', 'shield'],
        ['Attached bathroom', 'room', 'bath'],
        ['Air conditioning', 'room', 'wind'],
      ];
      const facilities = [];
      for (const [name, scope, icon] of facilityDefs)
        facilities.push(await post('/facilities', { name, scope, icon }));
      await call('PUT', `/hostels/${hostel.id}/facilities`, {
        facilityIds: facilities.filter((f, i) => facilityDefs[i][1] !== 'room').map((f) => f.id),
      });
      const building = await post('/buildings', {
        hostelId: hostel.id,
        code: 'A',
        name: 'Block A',
      });
      const floors = [];
      for (const n of [1, 2, 3])
        floors.push(
          await post('/floors', { buildingId: building.id, floorNo: n, name: `Floor ${n}` }),
        );
      const twin = await post('/room-types', {
        name: 'Twin sharing',
        capacity: 2,
        baseRent: 6500,
        description: 'Two beds, study desks',
      });
      const triple = await post('/room-types', {
        name: 'Triple sharing',
        capacity: 3,
        baseRent: 4800,
        description: 'Three beds, shared storage',
      });
      const rooms = [];
      for (const [fi, floor] of floors.entries()) {
        for (let k = 1; k <= 4; k++) {
          const t = k <= 2 ? twin : triple;
          rooms.push({
            room: await post('/rooms', {
              floorId: floor.id,
              roomTypeId: t.id,
              roomNo: `${fi + 1}0${k}`,
              createBeds: true,
            }),
            type: t,
          });
        }
      }
      const beds = [];
      for (const r of rooms)
        beds.push(...(await call('GET', `/beds?roomId=${r.room.id}&limit=20`)).rows);
      // one bed under maintenance, to show that status
      await call('PATCH', `/beds/${beds[beds.length - 1].id}`, { status: 'maintenance' });
      beds.pop();

      // ---- fee setup ----
      const cat = {};
      for (const [name, kind] of [
        ['Rent', 'recurring'],
        ['Mess', 'recurring'],
        ['Electricity', 'recurring'],
        ['Admission fee', 'one_time'],
      ])
        cat[name] = await post('/fees/categories', { name, kind });
      await post('/fees/structures', {
        categoryId: cat.Mess.id,
        hostelId: hostel.id,
        amount: 3200,
        frequency: 'monthly',
      });
      await post('/fees/structures', {
        categoryId: cat.Electricity.id,
        hostelId: hostel.id,
        amount: 350,
        frequency: 'monthly',
      });

      // ---- students, beds and deposits ----
      const N = Math.min(26, beds.length);
      const students = [];
      for (let i = 0; i < N; i++) {
        const [course, inst] = COURSES[i % COURSES.length];
        const [city, state] = CITIES[i % CITIES.length];
        const s = await post('/students', {
          fullName: `${FIRST_M[i % FIRST_M.length]} ${LAST[(i * 5) % LAST.length]}`,
          gender: 'male',
          dob: `${2001 + (i % 4)}-${String(1 + (i % 12)).padStart(2, '0')}-${String(3 + (i % 24)).padStart(2, '0')}`,
          mobile: `98765${String(43000 + i * 7).slice(-5)}`,
          email: `student${i + 1}@example.com`,
          bloodGroup: BLOOD[i % BLOOD.length],
          address: `${10 + i}, Station Road`,
          city,
          state,
          pincode: String(400000 + i * 37),
          institution: inst,
          course,
          yearOfStudy: 1 + (i % 4),
          guardians: [
            {
              guardian: {
                fullName: `${LAST[(i * 5) % LAST.length]} Senior`,
                mobile: `97000${String(10000 + i * 3).slice(-5)}`,
              },
              relation: 'Father',
              isPrimary: true,
              isEmergency: true,
            },
          ],
        });
        students.push(s);
      }
      // stagger move-in dates over the last ~5 months so the movement chart has a history
      const reserved = 2;
      for (let i = 0; i < N; i++) {
        const isReserved = i >= N - reserved;
        const start = isReserved
          ? iso(new Date(Date.now() + (3 + i) * 86400000))
          : daysAgo(2 + Math.floor((i * 150) / N));
        await post('/allocations', {
          studentId: students[i].id,
          bedId: beds[i].id,
          startDate: start,
        });
        if (!isReserved)
          await post('/deposits', {
            studentId: students[i].id,
            amount: 10000,
            mode: i % 3 ? 'upi' : 'cash',
            note: 'Security deposit',
          });
      }
      const living = students.slice(0, N - reserved);

      // ---- invoices for last month and this month, then collections (full, partial, none) ----
      const now = new Date();
      const ym = (d) => `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
      const prev = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
      const periods = [
        [ym(prev), iso(new Date(Date.UTC(prev.getUTCFullYear(), prev.getUTCMonth(), 10)))],
        [ym(now), iso(new Date(Date.now() + 12 * 86400000))],
      ];
      for (const [period, dueDate] of periods) {
        try {
          await post('/fees/invoices/generate', { hostelId: hostel.id, period, dueDate });
        } catch (e) {
          console.log('  invoice run skipped:', e.message.slice(0, 120));
        }
      }
      const modes = ['upi', 'cash', 'bank', 'card', 'upi'];
      for (let i = 0; i < living.length; i++) {
        const pattern = i % 5; // 0,1 pay all dues; 2 pays part; 3 pays one month; 4 pays nothing
        const dues = pattern <= 1 ? 99999 : pattern === 2 ? 5000 : pattern === 3 ? 6200 : 0;
        if (!dues) continue;
        try {
          const inv = await call(
            'GET',
            `/fees/invoices?studentId=${living[i].id}&status=open&limit=10`,
          );
          const total = inv.rows.reduce(
            (a, r) => a + Number(r.total) - Number(r.paid_amount ?? 0),
            0,
          );
          const amount = Math.min(total, dues);
          if (amount > 0)
            await post('/fees/payments', {
              studentId: living[i].id,
              amount,
              mode: modes[i % modes.length],
              reference: `TXN${100200 + i}`,
            });
        } catch (e) {
          console.log('  payment skipped:', e.message.slice(0, 120));
        }
      }
      // ---- fines and expenses ----
      for (const [i, reason, amount] of [
        [4, 'Late return after curfew (3 times)', 300],
        [9, 'Damaged window latch', 450],
        [14, 'Guest stayed overnight without approval', 500],
      ])
        await post('/fees/fines', { studentId: living[i].id, amount, reason });
      const expenses = [
        ['Electricity', 'Monthly electricity bill', 'MSEDCL', 18450, 3, true],
        ['Water', 'Water tanker supply', 'Pune Water Supply', 4200, 6, true],
        ['Housekeeping', 'Cleaning staff wages', 'Clean Pro Services', 12500, 8, true],
        ['Maintenance', 'Plumbing repair, Floor 2', 'Ganesh Plumbers', 3600, 10, true],
        ['Internet', 'Broadband 300 Mbps', 'Airtel Business', 2360, 12, true],
        ['Groceries', 'Mess provisions', 'Annapurna Traders', 26800, 2, true],
        ['Security', 'Night guard salary', 'Sentinel Security', 9000, 1, false],
        ['Furniture', 'Study tables (4)', 'Woodcraft', 14800, 0, false],
      ];
      for (const [category, title, vendor, amount, ago, approve] of expenses) {
        const e = await post('/expenses', {
          hostelId: hostel.id,
          category,
          title,
          vendor,
          amount,
          expenseDate: daysAgo(ago),
        });
        if (approve) await post(`/expenses/${e.id}/approve`, {});
      }

      // ---- leave, then attendance for the last 10 days ----
      const leaveDefs = [
        [1, 'home', -2, 2, 'Sister wedding at home town', 'Nashik', 'approve'],
        [6, 'medical', -1, 3, 'Dental treatment', 'Kothrud, Pune', 'approve'],
        [11, 'home', 4, 7, 'Festival break', 'Indore', 'approve'],
        [13, 'emergency', 1, 2, 'Family emergency', 'Nagpur', null],
        [17, 'other', 3, 5, 'Inter-college sports meet', 'Mumbai', null],
        [19, 'home', 6, 9, 'Cousin engagement', 'Jaipur', 'reject'],
      ];
      for (const [i, leaveType, from, to, reason, destination, act] of leaveDefs) {
        const l = await post('/leaves', {
          studentId: living[i].id,
          leaveType,
          fromDate: daysAgo(-from),
          toDate: daysAgo(-to),
          reason,
          destination,
        });
        if (act === 'approve') await post(`/leaves/${l.id}/approve`, {});
        if (act === 'reject')
          await post(`/leaves/${l.id}/reject`, { note: 'Exams scheduled that week' });
      }
      for (let d = 9; d >= 0; d--) {
        const date = daysAgo(d);
        const roster = await call('GET', `/attendance/roster?hostelId=${hostel.id}&date=${date}`);
        const entries = roster.rows.map((r, idx) => {
          if (r.on_leave) return { studentId: r.student_id, status: 'leave' };
          const roll = (idx * 7 + d * 3) % 17;
          if (roll === 0)
            return { studentId: r.student_id, status: 'absent', note: 'Not in room at roll call' };
          if (roll === 1 || (roll === 2 && d % 2))
            return { studentId: r.student_id, status: 'late', note: 'Returned after 10 pm' };
          return { studentId: r.student_id, status: 'present' };
        });
        if (entries.length) await post('/attendance/mark', { hostelId: hostel.id, date, entries });
      }
      console.log(
        `demo hostel ready: "Sunrise Residency (Boys)", ${N} students, sign in as ${OWNER.username} / ${OWNER.password}`,
      );
    } finally {
      await new Promise((r) => server.close(r));
      await owner.close();
    }
  },
  async down() {
    // Intentionally a no-op: removing a whole organization's data is a destructive operation and is done by hand.
  },
};
