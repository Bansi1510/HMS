# Migrations

Convention: **one file per table**, named `<14-digit timestamp>-create-<table>.js`, strictly increasing.
Each file holds the table's FINAL schema (columns, defaults, checks, unique/foreign keys, indexes, triggers,
RLS policies, per-table grants), so a fresh `npm run migrate` builds the complete schema with no ALTER history.

- `...-extensions-and-functions.js` and `...-roles-and-grants.js` are the only non-table files: extensions,
  shared SQL functions (`app_org_id`, `hms_set_updated_at`, ...) and the platform role's default privileges.
- Order matters: FK parents come first (e.g. `organizations` before `branches` before `hostels`).
- A function used by a single table lives in that table's file (and is dropped in its `down()`).
- ORM-only: use `queryInterface` and the helpers in `app/db/migrationHelpers.js`; anything Sequelize cannot
  express (extensions, SQL functions, RLS, GRANT) goes through `app/db/pgFeatures.js`. `tests/noRawSql.test.js` enforces this.
- `down()` drops only that table (and its own functions).

Adding a table: create `<next timestamp>-create-<table>.js` using `tenantTable` (tenant tables) or `table`,
add indexes, `addUpdatedAtTrigger`, `enableTenantRls`, then the model in `app/db/models` and the permission/seeder entries.
Changing an existing table once it has shipped: add a new `alter-<table>-...` migration (never edit an applied file);
before first release you may fold the change into the table's create file and re-verify the schema.
