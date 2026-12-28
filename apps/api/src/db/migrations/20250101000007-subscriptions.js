'use strict';
const { enableTenantRls, addUpdatedAtTrigger, makeImmutable } = require('../migrationHelpers');

module.exports = {
  async up(qi) {
    await qi.sequelize.transaction(async (tx) => {
      const q = (s) => qi.sequelize.query(s, { transaction: tx });

      // ---------------- platform-managed catalogue ----------------
      await q(`CREATE TABLE plans (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        code varchar(40) NOT NULL UNIQUE, name varchar(100) NOT NULL, description text,
        price_monthly numeric(14,2) NOT NULL CHECK (price_monthly >= 0),
        price_yearly numeric(14,2) NOT NULL CHECK (price_yearly >= 0),
        currency char(3) NOT NULL DEFAULT 'INR',
        tax_percent numeric(5,2) NOT NULL DEFAULT 18 CHECK (tax_percent >= 0 AND tax_percent <= 100),
        trial_days integer NOT NULL DEFAULT 0 CHECK (trial_days >= 0),
        is_active boolean NOT NULL DEFAULT true, is_public boolean NOT NULL DEFAULT true,
        is_trial_default boolean NOT NULL DEFAULT false, sort_order integer NOT NULL DEFAULT 0,
        created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now())`);
      await q('CREATE UNIQUE INDEX plans_one_trial_default ON plans (is_trial_default) WHERE is_trial_default');
      await q(`CREATE TABLE plan_features (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        plan_id uuid NOT NULL REFERENCES plans(id) ON DELETE CASCADE,
        feature_key varchar(80) NOT NULL,
        kind varchar(10) NOT NULL CHECK (kind IN ('flag','limit')),
        bool_value boolean, int_value integer CHECK (int_value IS NULL OR int_value >= 0),
        UNIQUE (plan_id, feature_key),
        CHECK ((kind = 'flag' AND bool_value IS NOT NULL) OR kind = 'limit'))`); // limit with NULL int_value = unlimited
      await addUpdatedAtTrigger(qi, 'plans', tx);

      // ---------------- tenant subscription data ----------------
      await q(`CREATE TABLE organization_subscriptions (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        organization_id uuid NOT NULL REFERENCES organizations(id),
        plan_id uuid NOT NULL REFERENCES plans(id),
        status varchar(12) NOT NULL CHECK (status IN ('trialing','active','past_due','expired','cancelled')),
        billing_cycle varchar(10) CHECK (billing_cycle IN ('monthly','yearly')),
        trial_ends_at timestamptz,
        current_period_start timestamptz NOT NULL DEFAULT now(),
        current_period_end timestamptz NOT NULL,
        grace_ends_at timestamptz,
        cancel_at_period_end boolean NOT NULL DEFAULT false,
        cancelled_at timestamptz,
        pending_plan_id uuid REFERENCES plans(id),
        created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
        UNIQUE (organization_id, id))`);
      await q(`CREATE UNIQUE INDEX org_one_live_subscription ON organization_subscriptions (organization_id) WHERE status IN ('trialing','active','past_due')`);
      await q('CREATE INDEX org_subs_period_idx ON organization_subscriptions (status, current_period_end)');

      await q(`CREATE TABLE subscription_history (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        organization_id uuid NOT NULL REFERENCES organizations(id),
        subscription_id uuid NOT NULL,
        event varchar(40) NOT NULL,
        from_plan_id uuid, to_plan_id uuid, from_status varchar(12), to_status varchar(12),
        detail jsonb, actor_type varchar(10) NOT NULL DEFAULT 'system', actor_id uuid,
        created_at timestamptz NOT NULL DEFAULT now(),
        FOREIGN KEY (organization_id, subscription_id) REFERENCES organization_subscriptions (organization_id, id))`);
      await q('CREATE INDEX sub_history_idx ON subscription_history (organization_id, created_at DESC)');

      await q(`CREATE TABLE subscription_invoices (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        organization_id uuid NOT NULL REFERENCES organizations(id),
        subscription_id uuid NOT NULL,
        invoice_number varchar(40) NOT NULL UNIQUE,
        plan_id uuid NOT NULL REFERENCES plans(id),
        kind varchar(10) NOT NULL CHECK (kind IN ('new','renewal','upgrade','downgrade')),
        billing_cycle varchar(10) NOT NULL CHECK (billing_cycle IN ('monthly','yearly')),
        period_start timestamptz NOT NULL, period_end timestamptz NOT NULL,
        list_price numeric(14,2) NOT NULL CHECK (list_price >= 0),
        credit_amount numeric(14,2) NOT NULL DEFAULT 0 CHECK (credit_amount >= 0),
        subtotal numeric(14,2) NOT NULL CHECK (subtotal >= 0),
        tax_percent numeric(5,2) NOT NULL, tax_amount numeric(14,2) NOT NULL CHECK (tax_amount >= 0),
        total numeric(14,2) NOT NULL CHECK (total >= 0),
        currency char(3) NOT NULL DEFAULT 'INR',
        status varchar(10) NOT NULL DEFAULT 'issued' CHECK (status IN ('issued','paid','void')),
        issued_at timestamptz NOT NULL DEFAULT now(), due_at timestamptz, paid_at timestamptz,
        created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
        FOREIGN KEY (organization_id, subscription_id) REFERENCES organization_subscriptions (organization_id, id),
        UNIQUE (organization_id, id),
        CHECK (subtotal = list_price - credit_amount), CHECK (total = subtotal + tax_amount),
        CHECK (period_end > period_start))`);
      await q('CREATE INDEX sub_invoices_org_idx ON subscription_invoices (organization_id, issued_at DESC)');
      // Issued invoices are immutable except issued -> paid|void (+ paid_at). Corrections = new invoice / void.
      await q(`CREATE OR REPLACE FUNCTION hms_invoice_guard() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
        IF OLD.status <> 'issued' THEN RAISE EXCEPTION 'invoice % is final (%)', OLD.invoice_number, OLD.status; END IF;
        IF NEW.organization_id <> OLD.organization_id OR NEW.subscription_id <> OLD.subscription_id OR NEW.invoice_number <> OLD.invoice_number
           OR NEW.plan_id <> OLD.plan_id OR NEW.kind <> OLD.kind OR NEW.billing_cycle <> OLD.billing_cycle OR NEW.period_start <> OLD.period_start
           OR NEW.period_end <> OLD.period_end OR NEW.list_price <> OLD.list_price OR NEW.credit_amount <> OLD.credit_amount OR NEW.subtotal <> OLD.subtotal
           OR NEW.tax_percent <> OLD.tax_percent OR NEW.tax_amount <> OLD.tax_amount OR NEW.total <> OLD.total OR NEW.currency <> OLD.currency
        THEN RAISE EXCEPTION 'invoice amounts are immutable'; END IF;
        RETURN NEW; END $$`);
      await q('CREATE TRIGGER trg_invoice_guard BEFORE UPDATE ON subscription_invoices FOR EACH ROW EXECUTE FUNCTION hms_invoice_guard()');
      await q(`CREATE OR REPLACE FUNCTION hms_no_delete() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'DELETE on % is not allowed', TG_TABLE_NAME; END $$`);
      await q('CREATE TRIGGER trg_invoice_nodelete BEFORE DELETE ON subscription_invoices FOR EACH ROW EXECUTE FUNCTION hms_no_delete()');

      await q(`CREATE TABLE subscription_payments (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        organization_id uuid NOT NULL REFERENCES organizations(id),
        invoice_id uuid NOT NULL,
        method varchar(10) NOT NULL CHECK (method IN ('razorpay','manual')),
        amount numeric(14,2) NOT NULL CHECK (amount > 0), currency char(3) NOT NULL DEFAULT 'INR',
        status varchar(20) NOT NULL CHECK (status IN ('created','pending_verification','succeeded','failed','rejected','mismatch')),
        razorpay_order_id varchar(60) UNIQUE, razorpay_payment_id varchar(60) UNIQUE,
        failure_reason varchar(200), created_by uuid REFERENCES users(id), paid_at timestamptz,
        created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
        FOREIGN KEY (organization_id, invoice_id) REFERENCES subscription_invoices (organization_id, id),
        UNIQUE (organization_id, id))`);
      await q('CREATE INDEX sub_payments_invoice_idx ON subscription_payments (organization_id, invoice_id)');
      await addUpdatedAtTrigger(qi, 'subscription_payments', tx);
      await addUpdatedAtTrigger(qi, 'subscription_invoices', tx);
      await addUpdatedAtTrigger(qi, 'organization_subscriptions', tx);

      await q(`CREATE TABLE manual_payment_requests (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        organization_id uuid NOT NULL REFERENCES organizations(id),
        payment_id uuid NOT NULL, invoice_id uuid NOT NULL,
        reference varchar(100) NOT NULL, amount numeric(14,2) NOT NULL CHECK (amount > 0),
        paid_on date NOT NULL, proof_file_id uuid, note varchar(300),
        status varchar(10) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
        reviewed_by uuid REFERENCES platform_admins(id), reviewed_at timestamptz, review_note varchar(300),
        created_by uuid REFERENCES users(id), created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
        FOREIGN KEY (organization_id, payment_id) REFERENCES subscription_payments (organization_id, id),
        UNIQUE (organization_id, id))`);
      // The same bank reference cannot back two live requests (blocks replay of one transfer).
      await q(`CREATE UNIQUE INDEX manual_reference_uq ON manual_payment_requests (lower(reference)) WHERE status <> 'rejected'`);
      await addUpdatedAtTrigger(qi, 'manual_payment_requests', tx);

      await q(`CREATE TABLE payment_transactions (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        organization_id uuid NOT NULL REFERENCES organizations(id), payment_id uuid,
        gateway varchar(10) NOT NULL, type varchar(10) NOT NULL CHECK (type IN ('order','payment','refund','manual')),
        gateway_ref varchar(80), amount numeric(14,2), status varchar(20), raw jsonb,
        created_at timestamptz NOT NULL DEFAULT now())`);
      await q('CREATE INDEX payment_tx_idx ON payment_transactions (organization_id, created_at DESC)');
      await makeImmutable(qi, 'payment_transactions', tx);
      await makeImmutable(qi, 'subscription_history', tx);

      await q(`CREATE TABLE webhook_events (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        provider varchar(20) NOT NULL, event_id varchar(100) NOT NULL, event_type varchar(60),
        payload jsonb NOT NULL, status varchar(12) NOT NULL DEFAULT 'received' CHECK (status IN ('received','processed','ignored','failed')),
        error varchar(300), attempts integer NOT NULL DEFAULT 0, received_at timestamptz NOT NULL DEFAULT now(), processed_at timestamptz,
        UNIQUE (provider, event_id))`);

      // Platform-wide + per-org gap-free-ish counters, allocated only through next_sequence().
      await q(`CREATE TABLE number_sequences (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        organization_id uuid REFERENCES organizations(id), scope varchar(40) NOT NULL, period varchar(20) NOT NULL DEFAULT '',
        next_value bigint NOT NULL DEFAULT 1)`);
      await q(`CREATE UNIQUE INDEX number_sequences_uq ON number_sequences (COALESCE(organization_id,'00000000-0000-0000-0000-000000000000'::uuid), scope, period)`);
      await q(`CREATE OR REPLACE FUNCTION next_sequence(p_org uuid, p_scope text, p_period text) RETURNS bigint
        LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
        DECLARE v bigint; BEGIN
          IF p_org IS NOT NULL AND p_org IS DISTINCT FROM app_org_id() AND session_user <> 'hms_platform' THEN
            RAISE EXCEPTION 'sequence for another organization'; END IF;
          INSERT INTO number_sequences (organization_id, scope, period, next_value) VALUES (p_org, p_scope, p_period, 2)
            ON CONFLICT (COALESCE(organization_id,'00000000-0000-0000-0000-000000000000'::uuid), scope, period)
            DO UPDATE SET next_value = number_sequences.next_value + 1 RETURNING next_value - 1 INTO v;
          RETURN v; END $$`);

      await q(`CREATE TABLE file_assets (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        organization_id uuid NOT NULL REFERENCES organizations(id),
        category varchar(30) NOT NULL, public_id varchar(300) NOT NULL UNIQUE,
        resource_type varchar(10) NOT NULL, delivery_type varchar(15) NOT NULL DEFAULT 'authenticated',
        format varchar(20), bytes bigint NOT NULL CHECK (bytes >= 0), original_filename varchar(255), mime varchar(100),
        uploaded_by uuid REFERENCES users(id), status varchar(10) NOT NULL DEFAULT 'active' CHECK (status IN ('active','deleted')),
        created_at timestamptz NOT NULL DEFAULT now(), deleted_at timestamptz,
        UNIQUE (organization_id, id))`);

      // ---------------- RLS ----------------
      for (const t of ['organization_subscriptions', 'subscription_history', 'subscription_invoices', 'subscription_payments', 'manual_payment_requests', 'payment_transactions', 'file_assets'])
        await enableTenantRls(qi, t, tx);

      // ---------------- privileges (defense in depth: a tenant can never mark money as paid) ----------------
      const app = (s) => q(s);
      await app('REVOKE ALL ON plans, plan_features, organization_subscriptions, subscription_history, subscription_invoices, subscription_payments, manual_payment_requests, payment_transactions, webhook_events, number_sequences, file_assets FROM hms_app');
      await app('GRANT SELECT ON plans, plan_features TO hms_app');
      await app('GRANT SELECT, INSERT ON organization_subscriptions, subscription_history, subscription_invoices, payment_transactions, manual_payment_requests, subscription_payments TO hms_app');
      await app('GRANT UPDATE (cancel_at_period_end, cancelled_at, pending_plan_id, updated_at) ON organization_subscriptions TO hms_app');
      await app('GRANT UPDATE (razorpay_order_id, updated_at) ON subscription_payments TO hms_app');
      await app('GRANT SELECT, INSERT ON file_assets TO hms_app');
      await app('GRANT UPDATE (status, deleted_at) ON file_assets TO hms_app');
      await app('GRANT EXECUTE ON FUNCTION next_sequence(uuid, text, text) TO hms_app');
      // Tenants may only create subscriptions as trials, invoices as 'issued', payments as 'created'/'pending_verification'.
      await app('DROP POLICY IF EXISTS tenant_isolation ON organization_subscriptions');
      await app(`CREATE POLICY sub_sel ON organization_subscriptions FOR SELECT USING (organization_id = app_org_id())`);
      await app(`CREATE POLICY sub_ins ON organization_subscriptions FOR INSERT WITH CHECK (organization_id = app_org_id() AND status = 'trialing')`);
      await app(`CREATE POLICY sub_upd ON organization_subscriptions FOR UPDATE USING (organization_id = app_org_id()) WITH CHECK (organization_id = app_org_id())`);
      await app('DROP POLICY IF EXISTS tenant_isolation ON subscription_invoices');
      await app(`CREATE POLICY inv_sel ON subscription_invoices FOR SELECT USING (organization_id = app_org_id())`);
      await app(`CREATE POLICY inv_ins ON subscription_invoices FOR INSERT WITH CHECK (organization_id = app_org_id() AND status = 'issued')`);
      await app('DROP POLICY IF EXISTS tenant_isolation ON subscription_payments');
      await app(`CREATE POLICY pay_sel ON subscription_payments FOR SELECT USING (organization_id = app_org_id())`);
      await app(`CREATE POLICY pay_ins ON subscription_payments FOR INSERT WITH CHECK (organization_id = app_org_id() AND status IN ('created','pending_verification'))`);
      await app(`CREATE POLICY pay_upd ON subscription_payments FOR UPDATE USING (organization_id = app_org_id()) WITH CHECK (organization_id = app_org_id() AND status IN ('created','pending_verification'))`);
      await app('DROP POLICY IF EXISTS tenant_isolation ON manual_payment_requests');
      await app(`CREATE POLICY mpr_sel ON manual_payment_requests FOR SELECT USING (organization_id = app_org_id())`);
      await app(`CREATE POLICY mpr_ins ON manual_payment_requests FOR INSERT WITH CHECK (organization_id = app_org_id() AND status = 'pending')`);

      await q(`DO $$ BEGIN IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='hms_platform') THEN
        GRANT SELECT ON ALL TABLES IN SCHEMA public TO hms_platform;
        GRANT INSERT, UPDATE, DELETE ON plans, plan_features TO hms_platform;
        GRANT INSERT, UPDATE ON organization_subscriptions, subscription_invoices, subscription_payments, manual_payment_requests, webhook_events TO hms_platform;
        GRANT INSERT ON subscription_history, payment_transactions, file_assets TO hms_platform;
        GRANT UPDATE (status, authz_version, updated_at) ON organizations TO hms_platform;
        GRANT EXECUTE ON FUNCTION next_sequence(uuid, text, text) TO hms_platform;
      END IF; END $$`);

      // ---------------- seed default plans (prices are placeholders; Super Admin edits them) ----------------
      const plan = async (code, name, m, y, trial, def, sort, features) => {
        const [[p]] = await qi.sequelize.query(
          `INSERT INTO plans (code, name, price_monthly, price_yearly, trial_days, is_trial_default, sort_order) VALUES (:code,:name,:m,:y,:trial,:def,:sort) RETURNING id`,
          { replacements: { code, name, m, y, trial, def, sort }, transaction: tx });
        for (const [k, v] of Object.entries(features)) {
          const flag = typeof v === 'boolean';
          await qi.sequelize.query('INSERT INTO plan_features (plan_id, feature_key, kind, bool_value, int_value) VALUES (:pid,:k,:kind,:b,:i)',
            { replacements: { pid: p.id, k, kind: flag ? 'flag' : 'limit', b: flag ? v : null, i: flag ? null : v }, transaction: tx });
        }
      };
      const optional = (...on) => Object.fromEntries(['mess', 'security', 'staff', 'maintenance', 'inventory', 'communication'].map((g) => [`group.${g}`, on.includes(g)]));
      await plan('starter', 'Starter', 999, 9990, 0, false, 10, { max_branches: 1, max_hostels: 2, max_beds: 100, max_students: 100, max_staff: 10, max_users: 10, storage_mb: 1024, ...optional() });
      await plan('standard', 'Standard', 2499, 24990, 14, true, 20, { max_branches: 3, max_hostels: 10, max_beds: 500, max_students: 500, max_staff: 50, max_users: 40, storage_mb: 5120, ...optional('mess', 'security', 'maintenance', 'communication') });
      await plan('premium', 'Premium', 4999, 49990, 0, false, 30, { max_branches: null, max_hostels: null, max_beds: null, max_students: null, max_staff: null, max_users: null, storage_mb: 20480, ...optional('mess', 'security', 'staff', 'maintenance', 'inventory', 'communication') });
    });
  },
  async down(qi) {
    for (const t of ['file_assets', 'number_sequences', 'webhook_events', 'payment_transactions', 'manual_payment_requests', 'subscription_payments', 'subscription_invoices', 'subscription_history', 'organization_subscriptions', 'plan_features', 'plans'])
      await qi.sequelize.query(`DROP TABLE IF EXISTS ${t} CASCADE`);
    await qi.sequelize.query('DROP FUNCTION IF EXISTS next_sequence(uuid, text, text)');
    await qi.sequelize.query('DROP FUNCTION IF EXISTS hms_invoice_guard()');
    await qi.sequelize.query('DROP FUNCTION IF EXISTS hms_no_delete()');
  },
};
