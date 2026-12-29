'use strict';
// Extensions + shared SQL helper functions used by all later migrations.
module.exports = {
  async up(qi) {
    const q = (s) => qi.sequelize.query(s);
    await q('CREATE EXTENSION IF NOT EXISTS pgcrypto');
    await q('CREATE EXTENSION IF NOT EXISTS btree_gist');
    await q('CREATE EXTENSION IF NOT EXISTS pg_trgm');
    // Tenant id for RLS, set per transaction by the app via set_config('app.org_id', <id>, true).
    // Returns NULL when unset => policies match nothing (fail closed).
    await q(`CREATE OR REPLACE FUNCTION app_org_id() RETURNS uuid LANGUAGE sql STABLE AS
      $$ SELECT NULLIF(current_setting('app.org_id', true), '')::uuid $$`);
    await q(`CREATE OR REPLACE FUNCTION hms_set_updated_at() RETURNS trigger LANGUAGE plpgsql AS
      $$ BEGIN NEW.updated_at = now(); RETURN NEW; END $$`);
    await q(`CREATE OR REPLACE FUNCTION hms_prevent_mutation() RETURNS trigger LANGUAGE plpgsql AS
      $$ BEGIN RAISE EXCEPTION '% on % is not allowed: table is append-only', TG_OP, TG_TABLE_NAME; END $$`);
  },
  async down(qi) {
    const q = (s) => qi.sequelize.query(s);
    await q('DROP FUNCTION IF EXISTS hms_prevent_mutation()');
    await q('DROP FUNCTION IF EXISTS hms_set_updated_at()');
    await q('DROP FUNCTION IF EXISTS app_org_id()');
  },
};
