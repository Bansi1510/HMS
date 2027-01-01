'use strict';
// Seeds ONE organization (owner, subscription) with its hostels and a full, consistent data set through the real API
// (same validation, numbering, allocation, invoice and ledger rules as production). DEV / DEMO ONLY.
const crypto = require('crypto');
const { Sequelize } = require('sequelize');
const pw = require('../../../../utils/lib/password');
const D = require('./data');

const iso = (d) => d.toISOString().slice(0, 10);
const daysAgo = (n) => iso(new Date(Date.now() - n * 86400000));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const pad = (n, w) => String(n).padStart(w, '0');

async function seedOrganization(cfg) {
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
  const { buildModels } = require('../../models');
  const O = buildModels(owner);
  if (await O.Organization.findOne({ where: { slug: cfg.slug }, paranoid: false })) {
    console.log(`${cfg.name}: already seeded, skipped`);
    await owner.close();
    return;
  }
  const plan = await O.Plan.findOne({ where: { code: cfg.planCode || 'premium' } });
  if (!plan) throw new Error('Run the default-plans seeder first');

  // ---- organization, owner, system roles, subscription (like registration does) ----
  const M = require('../../models');
  const { withTenant } = require('../../tenant');
  const { signAccess } = require('../../../helpers/tokenService');
  const { provisionSystemRoles } = require('../../../routes_controller/rbac/rbac.provision');
  const orgId = crypto.randomUUID();
  const user = await M.User.create({
    mobile: cfg.owner.mobile,
    name: cfg.owner.name,
    username: cfg.owner.username,
    passwordHash: pw.hash(cfg.owner.password),
    mustChangePassword: false,
  });
  await withTenant({ organizationId: orgId, userId: user.id }, async (ctx) => {
    const t = { transaction: ctx.transaction };
    await M.Organization.create(
      {
        id: orgId,
        name: cfg.name,
        slug: cfg.slug,
        status: 'active',
        ownerUserId: user.id,
        ...(cfg.profile || {}),
      },
      t,
    );
    await provisionSystemRoles(ctx);
    const membership = await M.OrganizationMember.create(
      { organizationId: orgId, userId: user.id, memberType: 'owner' },
      t,
    );
    const role = await M.Role.findOne({
      where: { organizationId: orgId, code: 'organization_owner' },
      ...t,
    });
    await M.UserRole.create(
      { organizationId: orgId, membershipId: membership.id, roleId: role.id, assignedBy: user.id },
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
    refreshExpiresAt: new Date(Date.now() + 6 * 3600 * 1000),
    deviceName: 'Demo seeder',
  });
  const org = await O.Organization.findByPk(orgId);
  const token = signAccess({
    userId: user.id,
    organizationId: orgId,
    sessionId: sid,
    authzVersion: org.authzVersion,
    expiresIn: '6h',
  });

  // ---- API client (stays under the global rate limit) ----
  const { createApp } = require('../../../app');
  const server = createApp().listen(0);
  const base = `http://127.0.0.1:${server.address().port}/api/v1`;
  let calls = 0;
  const call = async (method, path, body, expect = [200, 201]) => {
    ++calls;
    for (let attempt = 0; attempt < 3; attempt++) {
      const r = await fetch(base + path, {
        method,
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: body ? JSON.stringify(body) : undefined,
      });
      const j = await r.json().catch(() => ({}));
      if (r.status === 429) {
        await sleep(61000);
        continue;
      }
      if (r.status === 500 && attempt < 2) {
        await sleep(1500); // a rolled-back deadlock: safe to repeat
        continue;
      }
      if (!expect.includes(r.status))
        throw new Error(
          `${method} ${path} -> ${r.status} ${JSON.stringify(j.error || j).slice(0, 300)}`,
        );
      return j.data;
    }
    throw new Error(`${method} ${path} -> still rate limited`);
  };
  const post = (p, b, e) => call('POST', p, b, e);

  try {
    // ---- organization-level masters: facilities, room types, fee categories, vendors ----
    const facilities = [];
    for (const [name, scope, icon] of D.FACILITIES)
      facilities.push(await post('/facilities', { name, scope, icon }));
    const twin = await post('/room-types', {
      name: 'Twin sharing',
      capacity: 2,
      baseRent: cfg.rent.twin,
      description: 'Two beds, study desks and a cupboard',
    });
    const triple = await post('/room-types', {
      name: 'Triple sharing',
      capacity: 3,
      baseRent: cfg.rent.triple,
      description: 'Three beds, shared storage',
    });
    const cat = {};
    for (const [name, kind] of [
      ['Rent', 'recurring'],
      ['Mess', 'recurring'],
      ['Electricity', 'recurring'],
      ['Admission fee', 'one_time'],
    ])
      cat[name] = await post('/fees/categories', { name, kind });
    const vendors = {};
    for (const [key, v] of Object.entries(cfg.vendors)) vendors[key] = await post('/vendors', v);

    for (const [hi, h] of cfg.hostels.entries()) {
      const log = (m) => console.log(`  [${cfg.name} / ${h.code}] ${m}`);
      const girls = h.type === 'girls';
      const names = girls ? D.FEMALE : D.MALE;
      const mob = (kind, i) =>
        `${kind}${pad(cfg.orgNo * 10 + hi, 2)}${pad(10000 + i * 7, 6).slice(-6)}`.slice(0, 10);
      // ---- hostel, building, floors, rooms, beds ----
      const branch = await post('/organizations/branches', h.branch);
      const hostel = await post('/hostels', {
        branchId: branch.id,
        code: h.code,
        name: h.name,
        type: h.type,
        address: h.address,
        phone: h.phone,
        email: h.email,
      });
      await call('PUT', `/hostels/${hostel.id}/facilities`, {
        facilityIds: facilities.filter((f, i) => D.FACILITIES[i][1] !== 'room').map((f) => f.id),
      });
      const building = await post('/buildings', {
        hostelId: hostel.id,
        code: 'A',
        name: h.blockName || 'Block A',
      });
      const floors = [];
      for (const n of Array.from({ length: h.floors }, (_, k) => k + 1))
        floors.push(
          await post('/floors', { buildingId: building.id, floorNo: n, name: `Floor ${n}` }),
        );
      const rooms = [];
      for (const [fi, floor] of floors.entries())
        for (let k = 1; k <= 4; k++)
          rooms.push({
            room: await post('/rooms', {
              floorId: floor.id,
              roomTypeId: (k <= 2 ? twin : triple).id,
              roomNo: `${fi + 1}0${k}`,
              createBeds: true,
            }),
          });
      const beds = [];
      for (const r of rooms)
        beds.push(...(await call('GET', `/beds?roomId=${r.room.id}&limit=20`)).rows);
      await call('PATCH', `/beds/${beds[beds.length - 1].id}`, { status: 'maintenance' });
      beds.pop();
      log(`${rooms.length} rooms, ${beds.length} usable beds`);

      // ---- fee structures ----
      await post('/fees/structures', {
        categoryId: cat.Mess.id,
        hostelId: hostel.id,
        amount: cfg.messFee,
        frequency: 'monthly',
      });
      await post('/fees/structures', {
        categoryId: cat.Electricity.id,
        hostelId: hostel.id,
        amount: 350,
        frequency: 'monthly',
      });

      // ---- students with guardians, beds and deposits ----
      const N = Math.min(h.students, beds.length);
      const students = [];
      for (let i = 0; i < N; i++) {
        const [course, inst] = h.colleges[i % h.colleges.length];
        const [town, , pin] = D.TOWNS[(i + hi * 3) % D.TOWNS.length];
        const sur = D.SURNAME[(i * 5 + hi * 7) % D.SURNAME.length];
        const first = names[(i + hi * 9) % names.length];
        const guardians = [
          {
            guardian: {
              fullName: `${D.FATHER[(i + hi) % D.FATHER.length]} ${sur}`,
              mobile: mob('97', i),
            },
            relation: 'Father',
            isPrimary: true,
            isEmergency: true,
          },
        ];
        if (i % 2 === 0)
          guardians.push({
            guardian: {
              fullName: `${D.MOTHER[(i + hi) % D.MOTHER.length]} ${sur}`,
              mobile: mob('96', i),
            },
            relation: 'Mother',
            isPrimary: false,
            isEmergency: false,
          });
        students.push(
          await post('/students', {
            fullName: `${first} ${sur}`,
            gender: girls ? 'female' : 'male',
            dob: `${2001 + (i % 4)}-${pad(1 + (i % 12), 2)}-${pad(3 + (i % 24), 2)}`,
            mobile: mob('98', i),
            email: `${first}.${sur}${i + 1}.${h.code}@example.com`.toLowerCase(),
            bloodGroup: D.BLOOD[i % D.BLOOD.length],
            address: `${10 + i}, ${D.SOCIETY[i % D.SOCIETY.length]}`,
            city: town,
            state: 'Gujarat',
            pincode: pin,
            institution: inst,
            course,
            yearOfStudy: 1 + (i % 4),
            guardians,
          }),
        );
      }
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
      log(`${N} students allocated`);

      // ---- invoices for last month and this month, then collections ----
      const now = new Date();
      const ym = (d) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1, 2)}`;
      const prev = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
      for (const [period, dueDate] of [
        [ym(prev), iso(new Date(Date.UTC(prev.getUTCFullYear(), prev.getUTCMonth(), 10)))],
        [ym(now), iso(new Date(Date.now() + 12 * 86400000))],
      ])
        await post('/fees/invoices/generate', { hostelId: hostel.id, period, dueDate });
      const modes = ['upi', 'cash', 'bank', 'card', 'upi'];
      for (let i = 0; i < living.length; i++) {
        const pattern = i % 5;
        const dues = pattern <= 1 ? 99999 : pattern === 2 ? 5000 : pattern === 3 ? 6200 : 0;
        if (!dues) continue;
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
            reference: `GJ${hi}${100200 + i}`,
          });
      }
      for (const [i, reason, amount] of [
        [4, 'Late return after curfew (3 times)', 300],
        [9, 'Damaged window latch', 450],
        [14, 'Guest stayed overnight without approval', 500],
      ])
        await post('/fees/fines', { studentId: living[i].id, amount, reason });
      for (const [category, title, vendor, amount, ago, approve] of [
        ['Electricity', 'Monthly electricity bill', h.electricity, 18450, 3, true],
        ['Water', 'Water tanker supply', h.waterVendor, 4200, 6, true],
        ['Housekeeping', 'Cleaning staff wages', 'Shree Ji Facility Services', 12500, 8, true],
        ['Maintenance', 'Plumbing repair, Floor 2', 'Shree Ganesh Plumbing', 3600, 10, true],
        ['Internet', 'Fibre broadband 300 Mbps', 'Jio Fiber Business', 2360, 12, true],
        ['Groceries', 'Mess provisions (monthly)', h.grocer, 26800, 2, true],
        ['Security', 'Night guard salary', 'Rakshak Security Services', 9000, 1, false],
        ['Furniture', 'Study tables (4)', 'Jay Ambe Furniture', 14800, 0, false],
      ]) {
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

      // ---- leave and ten days of attendance ----
      for (const [i, leaveType, from, to, reason, destination, act] of [
        [1, 'home', -2, 2, 'Uttarayan holidays at home', D.TOWNS[0][0], 'approve'],
        [6, 'medical', -1, 3, 'Dental treatment', 'Navrangpura, Ahmedabad', 'approve'],
        [11, 'home', 4, 7, 'Navratri garba festival at home', D.TOWNS[2][0], 'approve'],
        [13, 'emergency', 1, 2, 'Family emergency', D.TOWNS[1][0], null],
        [17, 'other', 3, 5, 'Inter-college sports meet', 'Vadodara', null],
        [19, 'home', 6, 9, 'Cousin wedding', D.TOWNS[3][0], 'reject'],
      ]) {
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
          await post(`/leaves/${l.id}/reject`, { note: 'University exams scheduled that week' });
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
      log('fees, leave and attendance done');

      // ---- mess: plans, Gujarati weekly menu, subscriptions, meal attendance, visitors ----
      const mk = (name, price, o = {}) =>
        post('/mess/plans', { hostelId: hostel.id, name, monthlyPrice: price, ...o });
      const f = cfg.messFee;
      const full = await mk('Full board', f, {
        hasSnacks: true,
        description: 'Breakfast, lunch, snacks and dinner',
      });
      const std = await mk('Standard', f - 400, { description: 'Breakfast, lunch and dinner' });
      const lunchDinner = await mk('Lunch & dinner', f - 1200, { hasBreakfast: false });
      await mk('Lunch only', f - 2100, { hasBreakfast: false, hasDinner: false });
      const menu = [];
      for (let d = 0; d < 7; d++)
        for (const m of Object.keys(D.MENU))
          menu.push({ dayOfWeek: d, meal: m, items: D.MENU[m][d] });
      await call('PUT', '/mess/menu', { hostelId: hostel.id, entries: menu });
      const plans = [full, std, std, lunchDinner];
      const subscribed = [];
      for (const [i, s] of living.entries()) {
        if (i >= 20) break;
        const p = plans[i % plans.length];
        subscribed.push({
          s,
          p,
          sub: await post('/mess/subscriptions', {
            studentId: s.id,
            planId: p.id,
            fromDate: daysAgo(30),
          }),
        });
      }
      await call('PATCH', `/mess/subscriptions/${subscribed[5].sub.id}`, { status: 'paused' });
      const flag = {
        breakfast: 'has_breakfast',
        lunch: 'has_lunch',
        snacks: 'has_snacks',
        dinner: 'has_dinner',
      };
      for (let back = 4; back >= 0; back--)
        for (const meal of Object.keys(flag)) {
          const e2 = subscribed
            .filter((x, i) => i !== 5 && x.p[flag[meal]])
            .map((x, i) => ({
              studentId: x.s.id,
              taken: (i * 7 + back * 3 + meal.length) % 10 < 8,
            }))
            .filter((e) => e.taken);
          if (e2.length)
            await post('/mess/attendance/mark', {
              hostelId: hostel.id,
              date: daysAgo(back),
              meal,
              entries: e2,
            });
        }
      const V = [
        ['Kirtibhai Shah', 'Father', 'Monthly visit', 'aadhaar', '482910374651'],
        [
          'Hansaben Patel',
          'Mother',
          'Brought homemade thepla and khakhra',
          'aadhaar',
          '711930284617',
        ],
        ['Jayeshbhai Desai', 'Uncle', 'Admission paperwork', 'driving_licence', 'GJ0120190045123'],
        ['Dhara Mehta', 'Sister', 'Exam stationery', 'voter_id', 'XYZ1234567'],
        ['Rajesh Joshi', 'Friend', 'Project discussion', null, null],
        ['Jayaben Trivedi', 'Mother', 'Uttarayan visit', 'aadhaar', '635218497320'],
      ];
      const made = [];
      for (const [i, [name, rel, purpose, idt, idn]] of V.entries())
        made.push(
          await post('/visitors', {
            studentId: living[i].id,
            visitorName: name,
            relation: rel,
            phone: `9${hi}${cfg.orgNo}2${pad(111000 + i, 6)}`,
            purpose,
            ...(idt ? { idProofType: idt, idProofNo: idn } : {}),
          }),
        );
      await post(`/visitors/${made[0].id}/approve`, {});
      await post(`/visitors/${made[0].id}/check-in`);
      await post(`/visitors/${made[0].id}/check-out`);
      await post(`/visitors/${made[1].id}/approve`, {});
      await post(`/visitors/${made[1].id}/check-in`);
      await post(`/visitors/${made[2].id}/approve`, {});
      await post(`/visitors/${made[4].id}/reject`, { note: 'Not on the approved list' });
      log('mess and visitors done');

      // ---- staff, shifts, attendance, payroll ----
      const morning = await post('/staff/shifts', {
        hostelId: hostel.id,
        name: 'Morning',
        startTime: '06:00',
        endTime: '14:00',
      });
      const evening = await post('/staff/shifts', {
        hostelId: hostel.id,
        name: 'Evening',
        startTime: '14:00',
        endTime: '22:00',
      });
      const sm = (k) => D.STAFF_M[(k + hi * 3) % D.STAFF_M.length];
      const sf = (k) => D.STAFF_F[(k + hi) % D.STAFF_F.length];
      const P = [
        [girls ? sf(0) : sm(0), 'warden', 28000, morning],
        [sf(1), 'cook', 16500, morning],
        [sm(2), 'cook', 16000, evening],
        [sm(3), 'security', 14000, morning],
        [sm(4), 'security', 14000, evening],
        [sf(2), 'cleaner', 11000, morning],
        [sm(5), 'accountant', 24000, morning],
        [sm(6), 'maintenance', 15500, evening],
      ];
      const staff = [];
      for (const [i, [name, designation, baseSalary, shift]] of P.entries())
        staff.push(
          await post('/staff', {
            hostelId: hostel.id,
            fullName: name,
            designation,
            baseSalary: String(baseSalary),
            shiftId: shift.id,
            mobile: `9${pad(cfg.orgNo * 10 + hi, 2)}5${pad(100000 + i, 6)}`,
            joiningDate: '2025-04-01',
          }),
        );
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
        await post('/staff/attendance/mark', {
          hostelId: hostel.id,
          date: iso(d),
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
      const period = iso(first).slice(0, 7);
      await post('/staff/salary/generate', { hostelId: hostel.id, period });
      const slips = (
        await call('GET', `/staff/salary?hostelId=${hostel.id}&period=${period}&limit=100`)
      ).rows;
      for (const [i, s] of slips.entries()) {
        if (i === 1) await call('PATCH', `/staff/salary/${s.id}`, { allowances: '500.00' });
        if (i === 2) await call('PATCH', `/staff/salary/${s.id}`, { deductions: '250.00' });
        await post(`/staff/salary/${s.id}/approve`);
        if (i < slips.length - 1)
          await post(`/staff/salary/${s.id}/pay`, {
            mode: i % 2 ? 'upi' : 'bank',
            reference: `SAL-${h.code}-${period}-${pad(i + 1, 2)}`,
          });
      }
      await post('/staff/salary/generate', { hostelId: hostel.id, period: iso(now).slice(0, 7) });
      log('staff and payroll done');

      // ---- complaints and maintenance ----
      const fixer = staff.find((x) => x.designation === 'maintenance') || staff[0];
      const cleaner = staff.find((x) => x.designation === 'cleaner') || staff[0];
      const room = (i) => rooms[i % rooms.length].room.id;
      const stu = (i) => living[i % living.length].id;
      const cm = [];
      for (const [i, [title, category, priority, description]] of D.COMPLAINTS.entries())
        cm.push(
          await post('/complaints', {
            hostelId: hostel.id,
            title,
            category,
            priority,
            description,
            roomId: room(i),
            studentId: stu(i),
          }),
        );
      const S = (c, status, note) => post(`/complaints/${c.id}/status`, { status, note });
      const A = (c, s) => post(`/complaints/${c.id}/assign`, { staffId: s.id });
      const note = (c, body, isInternal = false) =>
        post(`/complaints/${c.id}/comments`, { body, isInternal });
      await note(cm[0], 'Student says it started after the last storm.');
      await A(cm[1], fixer);
      await note(cm[1], 'Plumber called, will visit tomorrow morning.');
      await note(cm[1], 'Budget approval pending for the new tap set.', true);
      await A(cm[3], fixer);
      await note(cm[3], 'Tube lights ordered.');
      await A(cm[4], cleaner);
      await S(cm[4], 'resolved', 'Room cleaned and the cleaner was briefed.');
      await A(cm[5], fixer);
      await S(cm[5], 'resolved', 'Spoke to both rooms; they agreed to keep it down.');
      await S(cm[5], 'closed');
      await post(`/complaints/${cm[6].id}/cancel`, {
        reason: 'Gate lock already replaced by the guard.',
      });
      await A(cm[7], fixer);
      await S(cm[7], 'resolved', 'Latch tightened.');
      await S(cm[7], 'in_progress', 'Latch is loose again.');
      await A(cm[8], fixer);
      await note(cm[8], 'Geyser element needs replacing.');
      const wo = [];
      for (const [i, [title, category, priority, estimatedCost, c, vendorName]] of [
        ['Replace ceiling fan', 'electrical', 'high', '1850.00', cm[0], 'Jay Ambe Electricals'],
        [
          'Fix bathroom tap and seal leak',
          'plumbing',
          'urgent',
          '1200.00',
          cm[1],
          'Shree Ganesh Plumbing',
        ],
        ['Replace corridor tube lights', 'electrical', 'medium', '2400.00', cm[3], null],
        ['Repaint second floor walls', 'painting', 'low', '18500.00', null, 'Rang Tarang Painters'],
        [
          'Replace geyser heating element',
          'appliance',
          'high',
          '2600.00',
          cm[8],
          'Jay Ambe Electricals',
        ],
        ['Repair study room table', 'carpentry', 'low', '900.00', null, null],
      ].entries())
        wo.push(
          await post('/maintenance', {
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
      await post(`/maintenance/${wo[1].id}/approve`, {
        scheduledOn: day(2),
        assignedToStaffId: fixer.id,
      });
      await post(`/maintenance/${wo[2].id}/approve`, {
        scheduledOn: day(0),
        assignedToStaffId: fixer.id,
      });
      await post(`/maintenance/${wo[2].id}/start`, {});
      for (const [k, cost] of [
        [3, '19250.00'],
        [4, '2850.50'],
      ]) {
        await post(`/maintenance/${wo[k].id}/approve`, {
          scheduledOn: day(-3),
          assignedToStaffId: fixer.id,
        });
        await post(`/maintenance/${wo[k].id}/start`, {});
        await post(`/maintenance/${wo[k].id}/complete`, {
          actualCost: cost,
          completedOn: daysAgo(1),
        });
      }
      await post(`/maintenance/${wo[5].id}/reject`, {
        reason: 'Table can be reused after a quick fix by staff.',
      });
      log('complaints and maintenance done');

      // ---- inventory, purchase orders, assets ----
      const it = [];
      for (const [code, name, category, unit, min, cost, open, used] of D.INVENTORY) {
        const item = await post('/inventory/items', {
          hostelId: hostel.id,
          code: `${h.code}-${code}`,
          name,
          category,
          unit,
          minStock: String(min),
          unitCost: String(cost),
          openingStock: String(open),
        });
        const parts = [0.5, 0.3, 0.2].map((x) => Math.floor(used * x));
        parts[0] += used - parts.reduce((a, b) => a + b, 0);
        for (const [k, q] of parts.entries())
          if (q > 0)
            await post(`/inventory/items/${item.id}/stock`, {
              type: 'out',
              quantity: String(q),
              reason: ['Kitchen', 'Housekeeping', 'Room supplies'][k],
              movedOn: daysAgo(12 - k * 4),
            });
        it.push(item);
      }
      const by = (c) => it.find((x) => x.code === `${h.code}-${c}`);
      await post(`/inventory/items/${by('GRC-SUGR').id}/stock`, {
        type: 'adjust',
        newStock: '10',
        reason: 'Monthly stock count',
        movedOn: daysAgo(2),
      });
      const po1 = await post('/purchase-orders', {
        hostelId: hostel.id,
        vendorId: vendors.grocer.id,
        orderDate: daysAgo(6),
        expectedOn: daysAgo(4),
        lines: [
          { itemId: by('GRC-RICE').id, quantity: '100', unitCost: '80' },
          { itemId: by('GRC-DAL').id, quantity: '40', unitCost: '138' },
        ],
      });
      await post(`/purchase-orders/${po1.id}/approve`);
      await post(`/purchase-orders/${po1.id}/receive`, { receivedOn: daysAgo(3) });
      const po2 = await post('/purchase-orders', {
        hostelId: hostel.id,
        vendorId: vendors.cleaning.id,
        orderDate: daysAgo(1),
        expectedOn: daysAgo(-3),
        lines: [
          { itemId: by('CLN-SOAP').id, quantity: '150', unitCost: '21' },
          { itemId: by('CLN-PHNL').id, quantity: '30', unitCost: '92' },
        ],
      });
      await post(`/purchase-orders/${po2.id}/approve`);
      await post('/purchase-orders', {
        hostelId: hostel.id,
        vendorId: vendors.electrical.id,
        orderDate: daysAgo(0),
        lines: [{ itemId: by('ELC-BULB').id, quantity: '60', unitCost: '105' }],
      });
      for (const [i, [name, category, r, cost, status, war]] of D.ASSETS.entries()) {
        const a = await post('/assets', {
          hostelId: hostel.id,
          name,
          category,
          roomId: r >= 0 && status === 'in_use' ? room(r) : undefined,
          purchaseCost: String(cost),
          purchaseDate: daysAgo(400 + i * 20),
          warrantyUntil:
            war === 1 ? daysAgo(-40 - i * 9) : i % 4 === 0 ? daysAgo(200) : daysAgo(-300),
          vendorId: vendors.electrical.id,
          serialNo: `SN-${h.code}-${1000 + i}`,
          status: status === 'under_repair' ? 'in_use' : status,
        });
        if (status === 'under_repair')
          await post(`/assets/${a.id}/status`, {
            status: 'under_repair',
            note: 'Heating element failed; technician called.',
          });
      }
      log('inventory and assets done');
    }
    console.log(
      `${cfg.name} ready: ${cfg.hostels.length} hostel(s). Sign in: ${cfg.owner.username} / ${cfg.owner.password}`,
    );
  } finally {
    await new Promise((r) => server.close(r));
    await owner.close();
  }
}

module.exports = { seedOrganization };
