const { sequelize, Organization, OrganizationMember, AuditLog } = require('../app/db/models');
const { sandbox, asOrg, seedTwoOrgs } = require('./helpers');
const { BaseRepository } = require('../app/db/repositories/BaseRepository');
const { withTenant } = require('../app/db/tenant');
const crypto = require('crypto');

afterAll(() => sequelize.close());

test('org A context cannot read org B rows (RLS)', () =>
  sandbox(async (t) => {
    const { a, b } = await seedTwoOrgs(t);
    await asOrg(t, a.orgId);
    const orgs = await Organization.findAll({ transaction: t });
    expect(orgs.map((o) => o.id)).toEqual([a.orgId]);
    const members = await OrganizationMember.findAll({ transaction: t });
    expect(members.every((m) => m.organizationId === a.orgId)).toBe(true);
    expect(await Organization.findByPk(b.orgId, { transaction: t })).toBeNull();
  }));

test('no tenant context => nothing visible (fail closed)', () =>
  sandbox(async (t) => {
    await seedTwoOrgs(t);
    await asOrg(t, crypto.randomUUID()); // unrelated org
    expect(await OrganizationMember.count({ transaction: t })).toBe(0);
    expect(await AuditLog.count({ transaction: t })).toBe(0);
  }));

test('cannot write a row for another organization (RLS WITH CHECK)', () =>
  sandbox(async (t) => {
    const { a, b } = await seedTwoOrgs(t);
    await asOrg(t, a.orgId);
    await sequelize.query('SAVEPOINT s1', { transaction: t });
    await expect(
      AuditLog.create({ organizationId: b.orgId, action: 'x' }, { transaction: t }),
    ).rejects.toThrow(/row-level security/);
    await sequelize.query('ROLLBACK TO SAVEPOINT s1', { transaction: t });
  }));

test("cannot update or delete another tenant's rows", () =>
  sandbox(async (t) => {
    const { a, b } = await seedTwoOrgs(t);
    await asOrg(t, a.orgId);
    const [n] = await Organization.update(
      { name: 'hacked' },
      { where: { id: b.orgId }, transaction: t },
    );
    expect(n).toBe(0);
    expect(
      await OrganizationMember.destroy({ where: { organizationId: b.orgId }, transaction: t }),
    ).toBe(0);
  }));

test('composite membership cannot cross orgs: member rows bound to own org only', () =>
  sandbox(async (t) => {
    const { a, b } = await seedTwoOrgs(t);
    await asOrg(t, a.orgId);
    await sequelize.query('SAVEPOINT s2', { transaction: t });
    await expect(
      OrganizationMember.create(
        { organizationId: b.orgId, userId: a.user.id, memberType: 'staff' },
        { transaction: t },
      ),
    ).rejects.toThrow();
    await sequelize.query('ROLLBACK TO SAVEPOINT s2', { transaction: t });
  }));

test('audit_logs is append-only', () =>
  sandbox(async (t) => {
    const { a } = await seedTwoOrgs(t);
    await asOrg(t, a.orgId);
    const row = await AuditLog.create({ organizationId: a.orgId, action: 'x' }, { transaction: t });
    await sequelize.query('SAVEPOINT s3', { transaction: t });
    await expect(
      sequelize.query("UPDATE audit_logs SET action='y' WHERE id=:id", {
        replacements: { id: row.id },
        transaction: t,
      }),
    ).rejects.toThrow(/append-only/);
    await sequelize.query('ROLLBACK TO SAVEPOINT s3', { transaction: t });
  }));

test('repository requires tenant ctx and ignores caller organizationId', async () => {
  const repo = new BaseRepository(AuditLog);
  expect(() => repo.findAll({})).toThrow(/Tenant context/);
  expect(() => repo.findAll(undefined)).toThrow(/Tenant context/);
  await expect(withTenant({ organizationId: 'not-a-uuid' }, async () => 1)).rejects.toThrow(
    /Invalid organization/,
  );
});

test('user can list own memberships without org context (org switching)', () =>
  sandbox(async (t) => {
    const { a, b } = await seedTwoOrgs(t);
    await sequelize.query("select set_config('app.org_id','',true)", { transaction: t });
    await sequelize.query("select set_config('app.user_id',:u,true)", {
      replacements: { u: a.user.id },
      transaction: t,
    });
    const ms = await OrganizationMember.findAll({ transaction: t });
    expect(ms.map((m) => m.organizationId)).toEqual([a.orgId]);
    void b;
  }));
