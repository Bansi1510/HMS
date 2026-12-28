'use strict';
const { enableTenantRls, addUpdatedAtTrigger } = require('../migrationHelpers');
module.exports = {
  async up(qi) {
    await qi.sequelize.transaction(async (tx) => {
      const q = (s) => qi.sequelize.query(s, { transaction: tx });
      await q(`ALTER TABLE organizations ADD COLUMN IF NOT EXISTS logo_file_id uuid, ADD COLUMN IF NOT EXISTS email varchar(255),
               ADD COLUMN IF NOT EXISTS phone varchar(20), ADD COLUMN IF NOT EXISTS address text, ADD COLUMN IF NOT EXISTS city varchar(100),
               ADD COLUMN IF NOT EXISTS state varchar(100), ADD COLUMN IF NOT EXISTS pincode varchar(10)`);

      await q(`CREATE TABLE branches (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        organization_id uuid NOT NULL REFERENCES organizations(id),
        code varchar(30) NOT NULL, name varchar(150) NOT NULL,
        address text, city varchar(100), state varchar(100), pincode varchar(10),
        phone varchar(20), email varchar(255),
        status varchar(20) NOT NULL DEFAULT 'active' CHECK (status IN ('active','inactive')),
        created_by uuid REFERENCES users(id),
        created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), deleted_at timestamptz,
        UNIQUE (organization_id, id)
      )`);
      await q('CREATE UNIQUE INDEX branches_org_code_uq ON branches (organization_id, lower(code)) WHERE deleted_at IS NULL');
      await addUpdatedAtTrigger(qi, 'branches', tx);
      await enableTenantRls(qi, 'branches', tx);

      // Menu Order (College-ERP style): per-organization label / icon / order / visibility overrides
      // for any group or module of the catalogue. Rights are not menu items.
      await q(`CREATE TABLE menu_overrides (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        organization_id uuid NOT NULL REFERENCES organizations(id),
        node_type varchar(10) NOT NULL CHECK (node_type IN ('group','module')),
        node_id uuid NOT NULL,
        label varchar(120), icon varchar(60), sort_order integer, is_active boolean,
        created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
        UNIQUE (organization_id, node_type, node_id)
      )`);
      await addUpdatedAtTrigger(qi, 'menu_overrides', tx);
      await enableTenantRls(qi, 'menu_overrides', tx);
    });
  },
  async down(qi) {
    await qi.sequelize.query('DROP TABLE IF EXISTS menu_overrides');
    await qi.sequelize.query('DROP TABLE IF EXISTS branches');
  },
};
