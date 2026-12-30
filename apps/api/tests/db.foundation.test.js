const { sequelize } = require('../app/db');
afterAll(() => sequelize.close());

test('runtime role is non-owner and cannot bypass RLS', async () => {
  const [[r]] = await sequelize.query(
    'select current_user cu, (select rolbypassrls from pg_roles where rolname=current_user) bypass, (select rolsuper from pg_roles where rolname=current_user) su',
  );
  expect(r.cu).toBe('hms_app');
  expect(r.bypass).toBe(false);
  expect(r.su).toBe(false);
});

test('app_org_id() fails closed and is transaction-scoped (pooler safe)', async () => {
  const id = '11111111-1111-1111-1111-111111111111';
  await sequelize.transaction(async (t) => {
    await sequelize.query("select set_config('app.org_id', :id, true)", {
      replacements: { id },
      transaction: t,
    });
    const [[a]] = await sequelize.query('select app_org_id() v', { transaction: t });
    expect(a.v).toBe(id);
  });
  const [[b]] = await sequelize.query('select app_org_id() v');
  expect(b.v).toBeNull();
});

test('schema cannot be modified by runtime role', async () => {
  await expect(sequelize.query('create table hack(x int)')).rejects.toThrow();
});
