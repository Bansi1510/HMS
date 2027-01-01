const crypto = require('crypto');
const request = require('supertest');
const { createApp } = require('../app/app');
const config = require('../config');
const { sequelize } = require('../app/db/models');
const { withTenant } = require('../app/db/tenant');
const { createOrg, addUser, cleanup, setSubscription } = require('./fixtures');

const app = createApp();
const T = (m, p, H, body) => {
  const r = request(app)
    [m]('/api/v1' + p)
    .set(H);
  return body ? r.send(body) : r;
};
const data = (r) => r.body.data;
let A, B, S, hA, hB, saved;
const sql = (org, q, replacements = {}) =>
  withTenant({ organizationId: org.id, userId: org.owner.user.id }, (ctx) =>
    sequelize.query(q, { replacements, transaction: ctx.transaction }),
  );
let seq = 0;
const phone = () => '+9161' + String(Date.now()).slice(-6) + String(++seq).padStart(2, '0');
const stu = (extra = {}) => ({
  fullName: 'Test Student ' + ++seq,
  gender: 'male',
  dob: '2004-05-17',
  mobile: phone(),
  ...extra,
});
async function hostel(o, code, branch) {
  const H = o.owner.H;
  let br =
    branch ||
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
const upload = (o, name) => {
  const publicId = `hms/${o.id}/student_document/${name}`;
  const version = 1700000000;
  return {
    publicId,
    version,
    signature: crypto
      .createHash('sha1')
      .update(`public_id=${publicId}&version=${version}abcd`)
      .digest('hex'),
    resourceType: 'image',
    bytes: 2048,
    format: 'jpg',
    originalFilename: name + '.jpg',
  };
};

beforeAll(async () => {
  saved = { ...config.cloudinary };
  Object.assign(config.cloudinary, { cloudName: 'demo', apiKey: '12345', apiSecret: 'abcd' });
  A = await createOrg('OrgA');
  B = await createOrg('OrgB');
  S = await createOrg('Starter', { plan: 'starter' });
  hA = await hostel(A, 'A1');
  hB = await hostel(B, 'B1');
}, 90000);
afterAll(async () => {
  Object.assign(config.cloudinary, saved);
  await cleanup();
  await sequelize.close();
}, 90000);

describe('students', () => {
  let st;
  test('direct admission creates the student, numbers it, links guardians, records history', async () => {
    const r = await T(
      'post',
      '/students',
      A.owner.H,
      stu({
        hostelId: hA.id,
        institution: 'ABC College',
        yearOfStudy: 2,
        guardians: [
          {
            guardian: { fullName: 'Ravi Kumar', mobile: '9876543210' },
            relation: 'father',
            isEmergency: true,
          },
          { guardian: { fullName: 'Sita Kumar', mobile: '9876543211' }, relation: 'mother' },
        ],
      }),
    );
    expect(r.status).toBe(201);
    st = data(r);
    expect(st.admission_no).toMatch(/^ADM\/\d{4}-\d{2}\/\d{5}$/);
    expect(st.status).toBe('active');
    expect(st.hostel_name).toBe('Hostel A1');
    const full = data(await T('get', `/students/${st.id}`, A.owner.H));
    expect(full.guardians.map((g) => [g.full_name, g.is_primary, g.mobile])).toEqual([
      ['Ravi Kumar', true, '+919876543210'],
      ['Sita Kumar', false, '+919876543211'],
    ]);
    expect(full.history).toHaveLength(1);
    expect(full.history[0]).toMatchObject({ from_status: null, to_status: 'active' });
    const second = data(await T('post', '/students', A.owner.H, stu()).expect(201));
    expect(Number(second.admission_no.slice(-5))).toBe(Number(st.admission_no.slice(-5)) + 1);
  });
  test('validation: strict, dob plausible, mobile normalised, no tenant id', async () => {
    await T('post', '/students', A.owner.H, stu({ dob: '2999-01-01' })).expect(400);
    await T('post', '/students', A.owner.H, stu({ gender: 'x' })).expect(400);
    await T('post', '/students', A.owner.H, stu({ mobile: '123' })).expect(400);
    await T('post', '/students', A.owner.H, stu({ organizationId: B.id })).expect(400);
    await T('post', '/students', A.owner.H, stu({ hostelId: hB.id })).expect(404); // another org's hostel
    await T('patch', `/students/${st.id}`, A.owner.H, {}).expect(400);
    await T('get', '/students/xyz', A.owner.H).expect(400);
  });
  test('duplicate mobile is a 409; update is partial and audited', async () => {
    await T('post', '/students', A.owner.H, stu({ mobile: st.mobile })).expect(409);
    const u = await T('patch', `/students/${st.id}`, A.owner.H, {
      course: 'B.Sc',
      bloodGroup: 'O+',
    });
    expect(u.status).toBe(200);
    expect(data(u)).toMatchObject({
      course: 'B.Sc',
      blood_group: 'O+',
      institution: 'ABC College',
    });
    const [rows] = await sql(A, "SELECT action FROM audit_logs WHERE entity='student'");
    expect(rows.map((r) => r.action)).toEqual(
      expect.arrayContaining(['student.create', 'student.update']),
    );
  });
  test('status changes need a reason and are recorded; active students cannot be deleted', async () => {
    await T('post', `/students/${st.id}/status`, A.owner.H, { status: 'inactive' }).expect(400);
    await T('post', `/students/${st.id}/status`, A.owner.H, {
      status: 'active',
      reason: 'no change',
    }).expect(422);
    await T('delete', `/students/${st.id}`, A.owner.H).expect(422);
    await T('post', `/students/${st.id}/status`, A.owner.H, {
      status: 'inactive',
      reason: 'On long leave',
    }).expect(200);
    const h = data(await T('get', `/students/${st.id}`, A.owner.H)).history;
    expect(h.map((x) => x.to_status)).toEqual(['inactive', 'active']);
    await expect(sql(A, "UPDATE student_status_history SET reason='x'")).rejects.toThrow(); // append-only
    expect(
      (await T('get', '/students?status=inactive', A.owner.H)).body.data.rows.map((x) => x.id),
    ).toContain(st.id);
  });
  test('search and filters', async () => {
    expect(
      (await T('get', `/students?q=${st.admission_no.slice(-5)}`, A.owner.H)).body.data.rows.length,
    ).toBeGreaterThan(0);
    expect(
      (await T('get', `/students?hostelId=${hA.id}&gender=female`, A.owner.H)).body.data.rows,
    ).toHaveLength(0);
    expect(
      (await T('get', `/students?q=${encodeURIComponent('%')}`, A.owner.H)).body.data.rows,
    ).toHaveLength(0); // wildcard is escaped
  });
  test('tenant isolation', async () => {
    await T('get', `/students/${st.id}`, B.owner.H).expect(404);
    await T('patch', `/students/${st.id}`, B.owner.H, { course: 'x' }).expect(404);
    expect((await T('get', '/students?limit=100', B.owner.H)).body.data.rows).toHaveLength(0);
    await expect(
      sql(
        B,
        "INSERT INTO students (organization_id, admission_no, full_name, gender, dob, hostel_id) VALUES (:o,'X','X','male','2000-01-01',:h)",
        { o: B.id, h: hA.id },
      ),
    ).rejects.toThrow();
    await T('post', `/students/${st.id}/guardians`, B.owner.H, {
      guardian: { fullName: 'X', mobile: '9876500000' },
      relation: 'x',
    }).expect(404);
  });
  test('delete is soft and frees nothing it should not', async () => {
    // linked guardians block the delete; unlink them first (non-primary before the primary)
    await T('delete', `/students/${st.id}`, A.owner.H).expect(409);
    const links = data(await T('get', `/students/${st.id}/guardians`, A.owner.H));
    for (const l of [...links].sort((x, y) => Number(x.is_primary) - Number(y.is_primary))) {
      await T('delete', `/students/${st.id}/guardians/${l.link_id}`, A.owner.H).expect(200);
    }
    await T('delete', `/students/${st.id}`, A.owner.H).expect(200);
    await T('get', `/students/${st.id}`, A.owner.H).expect(404);
    const [[row]] = await sql(A, 'SELECT deleted_at, admission_no FROM students WHERE id=:id', {
      id: st.id,
    });
    expect(row.deleted_at).not.toBeNull();
    await T('post', '/students', A.owner.H, stu({ mobile: st.mobile })).expect(201); // mobile free again, admission_no never reused
  });
});

describe('guardians', () => {
  let s;
  let g1;
  let g2;
  beforeAll(async () => {
    s = data(await T('post', '/students', A.owner.H, stu({ hostelId: hA.id })).expect(201));
  }, 30000);
  test('first link is primary; changing primary keeps exactly one', async () => {
    g1 = data(
      await T('post', `/students/${s.id}/guardians`, A.owner.H, {
        guardian: { fullName: 'P One', mobile: '9811111111' },
        relation: 'father',
      }).expect(201),
    );
    expect(g1.is_primary).toBe(true);
    g2 = data(
      await T('post', `/students/${s.id}/guardians`, A.owner.H, {
        guardian: { fullName: 'P Two', mobile: '9822222222' },
        relation: 'mother',
        isPrimary: true,
      }).expect(201),
    );
    const list = data(await T('get', `/students/${s.id}/guardians`, A.owner.H));
    expect(list.filter((x) => x.is_primary).map((x) => x.full_name)).toEqual(['P Two']);
  });
  test('rules: link once, cannot unlink/demote the primary while others exist, must give guardianId xor guardian', async () => {
    await T('post', `/students/${s.id}/guardians`, A.owner.H, {
      guardianId: g1.id,
      relation: 'father',
    }).expect(409);
    await T('post', `/students/${s.id}/guardians`, A.owner.H, { relation: 'x' }).expect(400);
    await T('delete', `/students/${s.id}/guardians/${g2.link_id}`, A.owner.H).expect(422);
    await T('patch', `/students/${s.id}/guardians/${g2.link_id}`, A.owner.H, {
      isPrimary: false,
    }).expect(422);
    await T('delete', `/students/${s.id}/guardians/${g1.link_id}`, A.owner.H).expect(200);
    await T('delete', `/guardians/${g1.id}`, A.owner.H).expect(200); // now unlinked everywhere
    await T('delete', `/guardians/${g2.id}`, A.owner.H).expect(409); // still linked
  });
  test('one guardian can be shared by siblings; cross-tenant guardian ids are refused', async () => {
    const sib = data(await T('post', '/students', A.owner.H, stu({ hostelId: hA.id })).expect(201));
    await T('post', `/students/${sib.id}/guardians`, A.owner.H, {
      guardianId: g2.id,
      relation: 'mother',
    }).expect(201);
    expect(data(await T('get', `/guardians/${g2.id}`, A.owner.H)).students).toHaveLength(2);
    await T('post', `/students/${sib.id}/guardians`, B.owner.H, {
      guardianId: g2.id,
      relation: 'x',
    }).expect(404);
    await T('get', `/guardians/${g2.id}`, B.owner.H).expect(404);
  });
});

describe('admission workflow', () => {
  let ap;
  const body = (x = {}) => ({
    fullName: 'Applicant ' + ++seq,
    gender: 'female',
    dob: '2005-02-02',
    mobile: phone(),
    guardianName: 'Dad A',
    guardianMobile: '9833333333',
    guardianRelation: 'father',
    hostelId: hA.id,
    expectedJoinDate: '2026-07-01',
    ...x,
  });
  test('submit → approve → admit creates the student and guardian', async () => {
    ap = data(await T('post', '/admissions', A.owner.H, body()).expect(201));
    expect(ap.status).toBe('submitted');
    expect(ap.application_no).toMatch(/^APP\//);
    await T('post', `/admissions/${ap.id}/admit`, A.owner.H, {}).expect(422); // not approved yet
    expect(
      data(await T('patch', `/admissions/${ap.id}`, A.owner.H, { course: 'MBA' })).course,
    ).toBe('MBA');
    expect(
      data(await T('post', `/admissions/${ap.id}/approve`, A.owner.H, { note: 'documents ok' }))
        .status,
    ).toBe('approved');
    await T('post', `/admissions/${ap.id}/approve`, A.owner.H, {}).expect(422);
    await T('patch', `/admissions/${ap.id}`, A.owner.H, { course: 'x' }).expect(422); // locked after approval
    const r = await T('post', `/admissions/${ap.id}/admit`, A.owner.H, {});
    expect(r.status).toBe(201);
    expect(data(r).admission).toMatchObject({ status: 'admitted' });
    expect(data(r).student).toMatchObject({
      full_name: ap.full_name,
      course: 'MBA',
      hostel_id: hA.id,
      joined_on: '2026-07-01',
      admission_id: ap.id,
    });
    const gs = data(await T('get', `/students/${data(r).student.id}/guardians`, A.owner.H));
    expect(gs.map((g) => [g.full_name, g.relation, g.is_primary])).toEqual([
      ['Dad A', 'father', true],
    ]);
    await T('post', `/admissions/${ap.id}/admit`, A.owner.H, {}).expect(422); // cannot admit twice
  });
  test('reject / cancel need a reason and are terminal', async () => {
    const a = data(await T('post', '/admissions', A.owner.H, body()).expect(201));
    await T('post', `/admissions/${a.id}/reject`, A.owner.H, {}).expect(400);
    expect(
      data(await T('post', `/admissions/${a.id}/reject`, A.owner.H, { reason: 'Seats full' }))
        .status,
    ).toBe('rejected');
    await T('post', `/admissions/${a.id}/approve`, A.owner.H, {}).expect(422);
    await T('post', `/admissions/${a.id}/cancel`, A.owner.H, { reason: 'Changed mind' }).expect(
      422,
    );
    const b = data(await T('post', '/admissions', A.owner.H, body()).expect(201));
    expect(
      data(
        await T('post', `/admissions/${b.id}/cancel`, A.owner.H, {
          reason: 'Withdrawn by applicant',
        }),
      ).status,
    ).toBe('cancelled');
    expect(
      (await T('get', '/admissions?status=rejected', A.owner.H)).body.data.rows.map((x) => x.id),
    ).toEqual([a.id]);
  });
  test('two concurrent admits create exactly one student', async () => {
    const a = data(await T('post', '/admissions', A.owner.H, body()).expect(201));
    await T('post', `/admissions/${a.id}/approve`, A.owner.H, {}).expect(200);
    const rs = await Promise.all([
      T('post', `/admissions/${a.id}/admit`, A.owner.H, {}),
      T('post', `/admissions/${a.id}/admit`, A.owner.H, {}),
    ]);
    expect(rs.map((r) => r.status).sort()).toEqual([201, 422]);
    expect(
      (await T('get', `/students?q=${encodeURIComponent(a.full_name)}`, A.owner.H)).body.data.rows,
    ).toHaveLength(1);
  });
  test('applications are tenant-isolated and reference checks hold', async () => {
    await T('get', `/admissions/${ap.id}`, B.owner.H).expect(404);
    await T('post', `/admissions/${ap.id}/reject`, B.owner.H, { reason: 'hostile reject' }).expect(
      404,
    );
    await T('post', '/admissions', B.owner.H, body({ hostelId: hA.id })).expect(404);
    await T('post', '/admissions', A.owner.H, body({ roomTypeId: crypto.randomUUID() })).expect(
      404,
    );
  });
});

describe('documents', () => {
  let s;
  let doc;
  beforeAll(async () => {
    s = data(await T('post', '/students', A.owner.H, stu({ hostelId: hA.id })).expect(201));
  }, 30000);
  test('upload signature is tenant-folder scoped; registration verifies it', async () => {
    const sig = await T('post', '/student-documents/signature', A.owner.H, { studentId: s.id });
    expect(sig.status).toBe(200);
    expect(sig.body.data.folder).toBe(`hms/${A.id}/student_document`);
    expect(JSON.stringify(sig.body)).not.toContain('abcd');
    const r = await T('post', '/student-documents', A.owner.H, {
      studentId: s.id,
      docType: 'id_proof',
      upload: upload(A, 'aadhaar1'),
    });
    expect(r.status).toBe(201);
    doc = data(r);
    expect(doc).toMatchObject({
      status: 'pending',
      doc_type: 'id_proof',
      student_name: s.full_name,
    });
    await T('post', '/student-documents', A.owner.H, {
      studentId: s.id,
      docType: 'id_proof',
      upload: upload(A, 'aadhaar1'),
    }).expect(409);
    await T('post', '/student-documents', A.owner.H, {
      studentId: s.id,
      docType: 'other',
      upload: { ...upload(A, 'bad'), signature: 'f'.repeat(40) },
    }).expect(400);
    await T('post', '/student-documents', A.owner.H, {
      studentId: s.id,
      docType: 'other',
      upload: upload(B, 'stolen'),
    }).expect(403);
    await T('post', '/student-documents', A.owner.H, {
      studentId: s.id,
      docType: 'other',
      upload: { ...upload(A, 'x'), format: 'exe' },
    }).expect(422);
    await T('post', '/student-documents', B.owner.H, {
      studentId: s.id,
      docType: 'other',
      upload: upload(B, 'y'),
    }).expect(404);
  });
  test('verify / reject workflow; verified documents are protected', async () => {
    await T('post', `/student-documents/${doc.id}/reject`, A.owner.H, {}).expect(400);
    const d2 = data(
      await T('post', '/student-documents', A.owner.H, {
        studentId: s.id,
        docType: 'address_proof',
        upload: upload(A, 'addr1'),
      }).expect(201),
    );
    expect(
      data(
        await T('post', `/student-documents/${d2.id}/reject`, A.owner.H, {
          reason: 'Blurry, upload again',
        }),
      ),
    ).toMatchObject({ status: 'rejected', reject_reason: 'Blurry, upload again' });
    await T('post', `/student-documents/${d2.id}/verify`, A.owner.H).expect(422); // decided already
    expect(data(await T('post', `/student-documents/${doc.id}/verify`, A.owner.H))).toMatchObject({
      status: 'verified',
    });
    await T('delete', `/student-documents/${doc.id}`, A.owner.H).expect(422);
    await T('delete', `/student-documents/${d2.id}`, A.owner.H).expect(200);
    expect(
      (await T('get', `/student-documents?studentId=${s.id}`, A.owner.H)).body.data.rows.map(
        (x) => x.id,
      ),
    ).toEqual([doc.id]);
  });
  test('viewing a file returns a short-lived signed link and is audited; photo needs a document', async () => {
    const l = await T('get', `/student-documents/${doc.id}/url`, A.owner.H);
    expect(l.status).toBe(200);
    expect(l.body.data.url).toMatch(
      /^https:\/\/api\.cloudinary\.com\/v1_1\/demo\/image\/download\?/,
    );
    expect(l.body.data.url).not.toContain('abcd');
    expect(l.body.data.expiresInSeconds).toBe(300);
    await T('get', `/student-documents/${doc.id}/url`, B.owner.H).expect(404);
    const [rows] = await sql(A, "SELECT action FROM audit_logs WHERE entity='student_document'");
    expect(rows.map((r) => r.action)).toContain('student_document.view_file');
    const [[f]] = await sql(A, 'SELECT file_id FROM student_documents WHERE id=:id', {
      id: doc.id,
    });
    await T('patch', `/students/${s.id}`, A.owner.H, { photoFileId: f.file_id }).expect(422); // that is an id_proof, not a photo
    const ph = data(
      await T('post', '/student-documents', A.owner.H, {
        studentId: s.id,
        docType: 'photo',
        upload: upload(A, 'face'),
      }).expect(201),
    );
    const [[pf]] = await sql(A, 'SELECT file_id FROM student_documents WHERE id=:id', {
      id: ph.id,
    });
    expect(
      data(await T('patch', `/students/${s.id}`, A.owner.H, { photoFileId: pf.file_id }))
        .photo_file_id,
    ).toBe(pf.file_id);
  });
  test('uploads are refused when the file store is not configured', async () => {
    const keep = { ...config.cloudinary };
    Object.assign(config.cloudinary, { cloudName: '', apiKey: '', apiSecret: '' });
    try {
      await T('post', '/student-documents/signature', A.owner.H, { studentId: s.id }).expect(503);
    } finally {
      Object.assign(config.cloudinary, keep);
    }
  });
});

describe('hostel scope, permissions, plan limits', () => {
  let s1;
  let s2;
  let loose;
  let scoped;
  let plain;
  let hA2;
  beforeAll(async () => {
    hA2 = await hostel(A, 'A2');
    s1 = data(await T('post', '/students', A.owner.H, stu({ hostelId: hA.id })).expect(201));
    s2 = data(await T('post', '/students', A.owner.H, stu({ hostelId: hA2.id })).expect(201));
    loose = data(await T('post', '/students', A.owner.H, stu()).expect(201));
    const role = data(await T('get', '/rbac/roles', A.owner.H)).find(
      (r) => r.code === 'organization_admin',
    );
    scoped = await addUser(A.id, { type: 'staff' });
    plain = await addUser(A.id, { type: 'staff' });
    await T('post', `/rbac/members/${scoped.member.id}/roles`, A.owner.H, {
      roleId: role.id,
      hostelId: hA.id,
    }).expect(201);
  }, 90000);
  test('no rights → 403', async () => {
    for (const p of ['/students', '/guardians', '/admissions', '/student-documents'])
      await T('get', p, plain.H).expect(403);
  });
  test('a hostel-scoped manager sees only their hostel; unassigned students are org-wide only', async () => {
    const ids = (await T('get', '/students?limit=100', scoped.H)).body.data.rows.map((x) => x.id);
    expect(ids).toContain(s1.id);
    expect(ids).not.toContain(s2.id);
    expect(ids).not.toContain(loose.id);
    await T('get', `/students/${s2.id}`, scoped.H).expect(403);
    await T('get', `/students/${loose.id}`, scoped.H).expect(403);
    await T('patch', `/students/${s1.id}`, scoped.H, { course: 'ok' }).expect(200);
    await T('patch', `/students/${s2.id}`, scoped.H, { course: 'no' }).expect(403);
    await T('post', '/students', scoped.H, stu({ hostelId: hA.id })).expect(201);
    await T('post', '/students', scoped.H, stu({ hostelId: hA2.id })).expect(403);
    await T('post', '/students', scoped.H, stu()).expect(403);
    await T('patch', `/students/${s1.id}`, scoped.H, { hostelId: hA2.id }).expect(403); // cannot hand a student to a hostel they don't manage
    await T('post', `/students/${s2.id}/guardians`, scoped.H, {
      guardian: { fullName: 'G', mobile: '9844444444' },
      relation: 'x',
    }).expect(403);
    await T('post', `/students/${s1.id}/guardians`, scoped.H, {
      guardian: { fullName: 'G', mobile: '9844444444' },
      relation: 'father',
    }).expect(201);
    const gl = (await T('get', '/guardians?limit=100', scoped.H)).body.data.rows;
    expect(gl.map((g) => g.full_name)).toContain('G');
    expect(
      (await T('get', '/guardians?limit=100', A.owner.H)).body.data.rows.length,
    ).toBeGreaterThanOrEqual(gl.length);
    await T('post', '/student-documents/signature', scoped.H, { studentId: s2.id }).expect(403);
  });
  test('scoped admissions follow the preferred hostel', async () => {
    const a1 = data(
      await T('post', '/admissions', A.owner.H, {
        fullName: 'S Mine',
        gender: 'male',
        dob: '2005-01-01',
        hostelId: hA.id,
      }).expect(201),
    );
    const a2 = data(
      await T('post', '/admissions', A.owner.H, {
        fullName: 'S Other',
        gender: 'male',
        dob: '2005-01-01',
        hostelId: hA2.id,
      }).expect(201),
    );
    expect(
      (await T('get', '/admissions?limit=100', scoped.H)).body.data.rows.map((x) => x.id),
    ).toEqual(expect.arrayContaining([a1.id]));
    expect(
      (await T('get', '/admissions?limit=100', scoped.H)).body.data.rows.map((x) => x.id),
    ).not.toContain(a2.id);
    await T('post', `/admissions/${a2.id}/approve`, scoped.H, {}).expect(403);
    await T('post', `/admissions/${a1.id}/approve`, scoped.H, {}).expect(200);
  });
  test('starter plan caps students at 100; alumni do not count', async () => {
    const h = await hostel(S, 'P1');
    await sql(
      S,
      `INSERT INTO students (organization_id, admission_no, full_name, gender, dob, hostel_id)
      SELECT :o, 'BULK-' || g, 'Bulk ' || g, 'male', '2000-01-01', :h FROM generate_series(1,100) g`,
      { o: S.id, h: h.id },
    );
    const r = await T('post', '/students', S.owner.H, stu({ hostelId: h.id }));
    expect(r.status).toBe(403);
    expect(r.body.error.code).toBe('PLAN_LIMIT_REACHED');
    const [[one]] = await sql(S, "SELECT id FROM students WHERE admission_no='BULK-1'");
    await T('post', `/students/${one.id}/status`, S.owner.H, {
      status: 'alumni',
      reason: 'Course completed',
    }).expect(200);
    await T('post', '/students', S.owner.H, stu({ hostelId: h.id })).expect(201);
    await T('post', `/students/${one.id}/status`, S.owner.H, {
      status: 'active',
      reason: 'Re-enrolled',
    }).expect(403); // back over the limit
  });
  test('a lapsed subscription blocks changes', async () => {
    await setSubscription(S.id, {
      plan: 'premium',
      status: 'active',
      periodEnd: new Date(Date.now() - 86400000),
    });
    await T('get', '/students', S.owner.H).expect(200);
    expect((await T('post', '/students', S.owner.H, stu())).status).toBe(402);
  });
});
