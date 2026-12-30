// Guard: the whole of app/ (services, migrations, seeders) reaches the database through Sequelize (ORM / queryInterface).
// The single allowed exception is db/pgFeatures.js: extensions, SQL-bodied functions, RLS policies and GRANTs have no ORM API.
const fs = require('fs');
const path = require('path');

const APP = path.join(__dirname, '..', 'app');
const ALLOWED = [`${path.sep}db${path.sep}pgFeatures.js`];
const walk = (d) =>
  fs
    .readdirSync(d, { withFileTypes: true })
    .flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));

describe('ORM-only data access', () => {
  const files = walk(APP).filter((f) => f.endsWith('.js') && !ALLOWED.some((a) => f.includes(a)));
  test('app code has files to check', () => expect(files.length).toBeGreaterThan(50));
  test('no .query( calls outside db/pgFeatures.js', () => {
    const offenders = files
      .filter((f) => /\.query\s*\(/.test(fs.readFileSync(f, 'utf8')))
      .map((f) => path.relative(APP, f));
    expect(offenders).toEqual([]);
  });
  test('no raw SQL statements in application code', () => {
    const sql =
      /['"`]\s*(SELECT\s.+\sFROM\s|INSERT\s+INTO\s|UPDATE\s+\w+\s+SET\s|DELETE\s+FROM\s)/i;
    const offenders = files
      .filter((f) => sql.test(fs.readFileSync(f, 'utf8')))
      .map((f) => path.relative(APP, f));
    expect(offenders).toEqual([]);
  });
});
