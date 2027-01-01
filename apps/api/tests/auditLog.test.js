const request = require('supertest');
const { createApp } = require('../app/app');
const { sequelize } = require('../app/db/models');
const { createOrg, addUser, cleanup } = require('./fixtures');
const { withTenant } = require('../app/db/tenant');
const { record } = require('../app/helpers/auditService');

const app = createApp();
const T = (m, p, H, body) => {
  const r = request(app)
    [m]('/api/v1' + p)
    .set(H);
  return body ? r.send(body) : r;
};
const data = (r) => r.body.data;
let A, B, nobody;

beforeAll(async () => {
  A = await createOrg('AudA');
  B = await createOrg('AudB');
  nobody = await addUser(A.id, { name: 'No rights' });
  // each organization records one audited change of its own (same helper every module uses)
  for (const [o, tag] of [
    [A, 'AAA'],
    [B, 'BBB'],
  ])
    await withTenant({ organizationId: o.id, userId: o.owner.user?.id || o.owner.userId }, (ctx) =>
      record(ctx, { action: 'visitor.create', entity: 'visitor', entityId: o.id, diff: { tag } }),
    );
}, 150000);
afterAll(async () => {
  await cleanup();
  await sequelize.close();
}, 90000);

describe('audit log', () => {
  test('each organization sees only its own activity', async () => {
    const a = data(await T('get', '/audit-logs', A.owner.H).expect(200));
    const b = data(await T('get', '/audit-logs', B.owner.H).expect(200));
    expect(a.rows.length).toBeGreaterThan(0);
    expect(b.rows.length).toBeGreaterThan(0);
    const ids = new Set(a.rows.map((r) => r.id));
    expect(b.rows.some((r) => ids.has(r.id))).toBe(false);
    expect(JSON.stringify(a.rows)).not.toContain('BBB');
    expect(JSON.stringify(b.rows)).not.toContain('AAA');
  });
  test('filters, paging and facets', async () => {
    const H = A.owner.H;
    const f = data(await T('get', '/audit-logs/facets', H).expect(200));
    expect(f.entities.length).toBeGreaterThan(0);
    const one = data(await T('get', `/audit-logs?limit=1&entity=${f.entities[0]}`, H).expect(200));
    expect(one.rows).toHaveLength(1);
    expect(one.meta.limit).toBe(1);
    await T('get', '/audit-logs?from=not-a-date', H).expect(400);
  });
  test('needs the audit_log.view right', async () => {
    await T('get', '/audit-logs', nobody.H).expect(403);
    await T('get', '/audit-logs', {}).expect(401);
  });
});
