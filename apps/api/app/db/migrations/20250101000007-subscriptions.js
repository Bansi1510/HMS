'use strict';
const h = require('../migrationHelpers');
const {
  T,
  Op,
  literal,
  id,
  uuid,
  str,
  chr,
  text,
  int,
  bool,
  json,
  date,
  num,
  ts,
  col,
  createdAt,
  updatedAt,
  orgId,
  createdBy,
  pg,
} = h;
// Billing: plans (platform catalogue), subscriptions, invoices, payments, manual payments, ledger, webhooks, number sequences, file assets.
// Default plans are seeded by app/db/seeders/20250101000002-default-plans.js (not here).
const gte0 = (f) => ({ fields: [f], where: { [f]: { [Op.gte]: 0 } } });
const money = (o) => num(14, 2, o);

module.exports = {
  async up(qi) {
    await qi.sequelize.transaction(async (tx) => {
      const schema = await pg.currentSchema(qi, tx);

      // ---------------- platform-managed catalogue ----------------
      await h.table(
        qi,
        tx,
        'plans',
        {
          id,
          code: str(40, { required: true, unique: true }),
          name: str(100, { required: true }),
          description: text(),
          price_monthly: money({ required: true }),
          price_yearly: money({ required: true }),
          currency: chr(3, { required: true, default: 'INR' }),
          tax_percent: num(5, 2, { required: true, default: 18 }),
          trial_days: int({ required: true, default: 0 }),
          is_active: bool({ required: true, default: true }),
          is_public: bool({ required: true, default: true }),
          is_trial_default: bool({ required: true, default: false }),
          sort_order: int({ required: true, default: 0 }),
          created_at: createdAt,
          updated_at: updatedAt,
        },
        {
          checks: [
            gte0('price_monthly'),
            gte0('price_yearly'),
            gte0('trial_days'),
            { fields: ['tax_percent'], where: { tax_percent: { [Op.between]: [0, 100] } } },
          ],
        },
      );
      await h.index(qi, tx, 'plans', 'plans_one_trial_default', ['is_trial_default'], {
        unique: true,
        where: { is_trial_default: true },
      });
      await h.table(
        qi,
        tx,
        'plan_features',
        {
          id,
          plan_id: uuid({ required: true, ref: 'plans', onDelete: 'CASCADE' }),
          feature_key: str(80, { required: true }),
          kind: str(10, { required: true }),
          bool_value: bool(),
          int_value: int(),
        },
        {
          uniques: [['plan_id', 'feature_key']],
          checks: [
            ['kind', ['flag', 'limit']],
            {
              fields: ['int_value'],
              where: { [Op.or]: [{ int_value: null }, { int_value: { [Op.gte]: 0 } }] },
            },
            // a limit with NULL int_value = unlimited
            {
              fields: ['kind', 'bool_value'],
              where: {
                [Op.or]: [
                  { [Op.and]: [{ kind: 'flag' }, { bool_value: { [Op.ne]: null } }] },
                  { kind: 'limit' },
                ],
              },
            },
          ],
        },
      );
      await h.addUpdatedAtTrigger(qi, 'plans', tx);

      // ---------------- tenant subscription data ----------------
      await h.table(
        qi,
        tx,
        'organization_subscriptions',
        {
          id,
          organization_id: orgId,
          plan_id: uuid({ required: true, ref: 'plans' }),
          status: str(12, { required: true }),
          billing_cycle: str(10),
          trial_ends_at: ts(),
          current_period_start: createdAt,
          current_period_end: ts({ required: true }),
          grace_ends_at: ts(),
          cancel_at_period_end: bool({ required: true, default: false }),
          cancelled_at: ts(),
          pending_plan_id: uuid({ ref: 'plans' }),
          created_at: createdAt,
          updated_at: updatedAt,
        },
        {
          checks: [
            ['status', ['trialing', 'active', 'past_due', 'expired', 'cancelled']],
            ['billing_cycle', ['monthly', 'yearly']],
          ],
          uniques: [['organization_id', 'id']],
        },
      );
      await h.index(
        qi,
        tx,
        'organization_subscriptions',
        'org_one_live_subscription',
        ['organization_id'],
        { unique: true, where: { status: { [Op.in]: ['trialing', 'active', 'past_due'] } } },
      );
      await h.index(qi, tx, 'organization_subscriptions', 'org_subs_period_idx', [
        'status',
        'current_period_end',
      ]);

      await h.table(
        qi,
        tx,
        'subscription_history',
        {
          id,
          organization_id: orgId,
          subscription_id: uuid({ required: true }),
          event: str(40, { required: true }),
          from_plan_id: uuid(),
          to_plan_id: uuid(),
          from_status: str(12),
          to_status: str(12),
          detail: json(),
          actor_type: str(10, { required: true, default: 'system' }),
          actor_id: uuid(),
          created_at: createdAt,
        },
        {
          fks: [
            { fields: ['organization_id', 'subscription_id'], table: 'organization_subscriptions' },
          ],
        },
      );
      await h.index(qi, tx, 'subscription_history', 'sub_history_idx', [
        'organization_id',
        h.desc('created_at'),
      ]);

      await h.table(
        qi,
        tx,
        'subscription_invoices',
        {
          id,
          organization_id: orgId,
          subscription_id: uuid({ required: true }),
          invoice_number: str(40, { required: true, unique: true }),
          plan_id: uuid({ required: true, ref: 'plans' }),
          kind: str(10, { required: true }),
          billing_cycle: str(10, { required: true }),
          period_start: ts({ required: true }),
          period_end: ts({ required: true }),
          list_price: money({ required: true }),
          credit_amount: money({ required: true, default: 0 }),
          subtotal: money({ required: true }),
          tax_percent: num(5, 2, { required: true }),
          tax_amount: money({ required: true }),
          total: money({ required: true }),
          currency: chr(3, { required: true, default: 'INR' }),
          status: str(10, { required: true, default: 'issued' }),
          issued_at: createdAt,
          due_at: ts(),
          paid_at: ts(),
          created_at: createdAt,
          updated_at: updatedAt,
        },
        {
          fks: [
            { fields: ['organization_id', 'subscription_id'], table: 'organization_subscriptions' },
          ],
          uniques: [['organization_id', 'id']],
          checks: [
            ['kind', ['new', 'renewal', 'upgrade', 'downgrade']],
            ['billing_cycle', ['monthly', 'yearly']],
            ['status', ['issued', 'paid', 'void']],
            gte0('list_price'),
            gte0('credit_amount'),
            gte0('subtotal'),
            gte0('tax_amount'),
            gte0('total'),
            {
              fields: ['subtotal'],
              where: { subtotal: { [Op.eq]: literal('list_price - credit_amount') } },
            },
            { fields: ['total'], where: { total: { [Op.eq]: literal('subtotal + tax_amount') } } },
            { fields: ['period_end'], where: { period_end: { [Op.gt]: literal('period_start') } } },
          ],
        },
      );
      await h.index(qi, tx, 'subscription_invoices', 'sub_invoices_org_idx', [
        'organization_id',
        h.desc('issued_at'),
      ]);
      // Issued invoices are immutable except issued -> paid|void (+ paid_at). Corrections = new invoice / void.
      await h.fnCreate(qi, tx, {
        name: 'hms_invoice_guard',
        returns: 'trigger',
        language: 'plpgsql',
        body: `BEGIN
        IF OLD.status <> 'issued' THEN RAISE EXCEPTION 'invoice % is final (%)', OLD.invoice_number, OLD.status; END IF;
        IF NEW.organization_id <> OLD.organization_id OR NEW.subscription_id <> OLD.subscription_id OR NEW.invoice_number <> OLD.invoice_number
           OR NEW.plan_id <> OLD.plan_id OR NEW.kind <> OLD.kind OR NEW.billing_cycle <> OLD.billing_cycle OR NEW.period_start <> OLD.period_start
           OR NEW.period_end <> OLD.period_end OR NEW.list_price <> OLD.list_price OR NEW.credit_amount <> OLD.credit_amount OR NEW.subtotal <> OLD.subtotal
           OR NEW.tax_percent <> OLD.tax_percent OR NEW.tax_amount <> OLD.tax_amount OR NEW.total <> OLD.total OR NEW.currency <> OLD.currency
        THEN RAISE EXCEPTION 'invoice amounts are immutable'; END IF;
        RETURN NEW; END`,
      });
      await h.trigger(
        qi,
        tx,
        'subscription_invoices',
        'trg_invoice_guard',
        'before',
        ['update'],
        'hms_invoice_guard',
      );
      await h.fnCreate(qi, tx, {
        name: 'hms_no_delete',
        returns: 'trigger',
        language: 'plpgsql',
        body: "BEGIN RAISE EXCEPTION 'DELETE on % is not allowed', TG_TABLE_NAME; END",
      });
      await h.trigger(
        qi,
        tx,
        'subscription_invoices',
        'trg_invoice_nodelete',
        'before',
        ['delete'],
        'hms_no_delete',
      );

      await h.table(
        qi,
        tx,
        'subscription_payments',
        {
          id,
          organization_id: orgId,
          invoice_id: uuid({ required: true }),
          method: str(10, { required: true }),
          amount: money({ required: true }),
          currency: chr(3, { required: true, default: 'INR' }),
          status: str(20, { required: true }),
          razorpay_order_id: str(60, { unique: true }),
          razorpay_payment_id: str(60, { unique: true }),
          failure_reason: str(200),
          created_by: createdBy,
          paid_at: ts(),
          created_at: createdAt,
          updated_at: updatedAt,
        },
        {
          fks: [{ fields: ['organization_id', 'invoice_id'], table: 'subscription_invoices' }],
          uniques: [['organization_id', 'id']],
          checks: [
            ['method', ['razorpay', 'manual']],
            { fields: ['amount'], where: { amount: { [Op.gt]: 0 } } },
            [
              'status',
              ['created', 'pending_verification', 'succeeded', 'failed', 'rejected', 'mismatch'],
            ],
          ],
        },
      );
      await h.index(qi, tx, 'subscription_payments', 'sub_payments_invoice_idx', [
        'organization_id',
        'invoice_id',
      ]);
      for (const t of [
        'subscription_payments',
        'subscription_invoices',
        'organization_subscriptions',
      ])
        await h.addUpdatedAtTrigger(qi, t, tx);

      await h.table(
        qi,
        tx,
        'manual_payment_requests',
        {
          id,
          organization_id: orgId,
          payment_id: uuid({ required: true }),
          invoice_id: uuid({ required: true }),
          reference: str(100, { required: true }),
          amount: money({ required: true }),
          paid_on: date({ required: true }),
          proof_file_id: uuid(),
          note: str(300),
          status: str(10, { required: true, default: 'pending' }),
          reviewed_by: uuid({ ref: 'platform_admins' }),
          reviewed_at: ts(),
          review_note: str(300),
          created_by: createdBy,
          created_at: createdAt,
          updated_at: updatedAt,
        },
        {
          fks: [{ fields: ['organization_id', 'payment_id'], table: 'subscription_payments' }],
          uniques: [['organization_id', 'id']],
          checks: [
            { fields: ['amount'], where: { amount: { [Op.gt]: 0 } } },
            ['status', ['pending', 'approved', 'rejected']],
          ],
        },
      );
      // The same bank reference cannot back two live requests (blocks replay of one transfer).
      await h.index(
        qi,
        tx,
        'manual_payment_requests',
        'manual_reference_uq',
        [h.lower('reference')],
        { unique: true, where: { status: { [Op.ne]: 'rejected' } } },
      );
      await h.addUpdatedAtTrigger(qi, 'manual_payment_requests', tx);

      await h.table(
        qi,
        tx,
        'payment_transactions',
        {
          id,
          organization_id: orgId,
          payment_id: uuid(),
          gateway: str(10, { required: true }),
          type: str(10, { required: true }),
          gateway_ref: str(80),
          amount: money(),
          status: str(20),
          raw: json(),
          created_at: createdAt,
        },
        { checks: [['type', ['order', 'payment', 'refund', 'manual']]] },
      );
      await h.index(qi, tx, 'payment_transactions', 'payment_tx_idx', [
        'organization_id',
        h.desc('created_at'),
      ]);
      await h.makeImmutable(qi, 'payment_transactions', tx);
      await h.makeImmutable(qi, 'subscription_history', tx);

      await h.table(
        qi,
        tx,
        'webhook_events',
        {
          id,
          provider: str(20, { required: true }),
          event_id: str(100, { required: true }),
          event_type: str(60),
          payload: json({ required: true }),
          status: str(12, { required: true, default: 'received' }),
          error: str(300),
          attempts: int({ required: true, default: 0 }),
          received_at: createdAt,
          processed_at: ts(),
        },
        {
          checks: [['status', ['received', 'processed', 'ignored', 'failed']]],
          uniques: [['provider', 'event_id']],
        },
      );

      // Platform-wide + per-org gap-free-ish counters, allocated only through next_sequence().
      await h.table(qi, tx, 'number_sequences', {
        id,
        organization_id: uuid({ ref: 'organizations' }),
        scope: str(40, { required: true }),
        period: str(20, { required: true, default: '' }),
        next_value: col(T.BIGINT, { required: true, default: 1 }),
      });
      await h.index(
        qi,
        tx,
        'number_sequences',
        'number_sequences_uq',
        [h.coalesceZero('organization_id'), 'scope', 'period'],
        { unique: true },
      );
      await h.fnCreate(qi, tx, {
        name: 'next_sequence',
        params: 'p_org uuid, p_scope text, p_period text',
        returns: 'bigint',
        language: 'plpgsql',
        options: `SECURITY DEFINER SET search_path = ${schema}`,
        body: `DECLARE v bigint; BEGIN
          IF p_org IS NOT NULL AND p_org IS DISTINCT FROM app_org_id() AND session_user <> 'hms_platform' THEN
            RAISE EXCEPTION 'sequence for another organization'; END IF;
          INSERT INTO number_sequences (organization_id, scope, period, next_value) VALUES (p_org, p_scope, p_period, 2)
            ON CONFLICT (COALESCE(organization_id, ${pg.ZERO_UUID}), scope, period)
            DO UPDATE SET next_value = number_sequences.next_value + 1 RETURNING next_value - 1 INTO v;
          RETURN v; END`,
      });

      await h.table(
        qi,
        tx,
        'file_assets',
        {
          id,
          organization_id: orgId,
          category: str(30, { required: true }),
          public_id: str(300, { required: true, unique: true }),
          resource_type: str(10, { required: true }),
          delivery_type: str(15, { required: true, default: 'authenticated' }),
          format: str(20),
          bytes: col(T.BIGINT, { required: true }),
          original_filename: str(255),
          mime: str(100),
          uploaded_by: createdBy,
          status: str(10, { required: true, default: 'active' }),
          created_at: createdAt,
          deleted_at: ts(),
        },
        {
          checks: [gte0('bytes'), ['status', ['active', 'deleted']]],
          uniques: [['organization_id', 'id']],
        },
      );

      // ---------------- RLS ----------------
      for (const t of [
        'organization_subscriptions',
        'subscription_history',
        'subscription_invoices',
        'subscription_payments',
        'manual_payment_requests',
        'payment_transactions',
        'file_assets',
      ])
        await h.enableTenantRls(qi, t, tx);

      // ---------------- privileges (defense in depth: a tenant can never mark money as paid) ----------------
      await pg.revoke(
        qi,
        tx,
        'ALL',
        'plans, plan_features, organization_subscriptions, subscription_history, subscription_invoices, subscription_payments, manual_payment_requests, payment_transactions, webhook_events, number_sequences, file_assets',
        'hms_app',
      );
      await pg.grant(qi, tx, 'SELECT', 'plans, plan_features', 'hms_app');
      await pg.grant(
        qi,
        tx,
        'SELECT, INSERT',
        'organization_subscriptions, subscription_history, subscription_invoices, payment_transactions, manual_payment_requests, subscription_payments',
        'hms_app',
      );
      await pg.grant(
        qi,
        tx,
        'UPDATE (cancel_at_period_end, cancelled_at, pending_plan_id, updated_at)',
        'organization_subscriptions',
        'hms_app',
      );
      await pg.grant(
        qi,
        tx,
        'UPDATE (razorpay_order_id, updated_at)',
        'subscription_payments',
        'hms_app',
      );
      await pg.grant(qi, tx, 'SELECT, INSERT', 'file_assets', 'hms_app');
      await pg.grant(qi, tx, 'UPDATE (status, deleted_at)', 'file_assets', 'hms_app');
      await pg.grant(qi, tx, 'EXECUTE', 'FUNCTION next_sequence(uuid, text, text)', 'hms_app');
      // Tenants may only create subscriptions as trials, invoices as 'issued', payments as 'created'/'pending_verification'.
      const own = 'organization_id = app_org_id()';
      await pg.dropPolicy(qi, tx, 'organization_subscriptions', 'tenant_isolation');
      await pg.createPolicy(qi, tx, 'organization_subscriptions', 'sub_sel', {
        command: 'SELECT',
        using: own,
      });
      await pg.createPolicy(qi, tx, 'organization_subscriptions', 'sub_ins', {
        command: 'INSERT',
        check: `${own} AND status = 'trialing'`,
      });
      await pg.createPolicy(qi, tx, 'organization_subscriptions', 'sub_upd', {
        command: 'UPDATE',
        using: own,
        check: own,
      });
      await pg.dropPolicy(qi, tx, 'subscription_invoices', 'tenant_isolation');
      await pg.createPolicy(qi, tx, 'subscription_invoices', 'inv_sel', {
        command: 'SELECT',
        using: own,
      });
      await pg.createPolicy(qi, tx, 'subscription_invoices', 'inv_ins', {
        command: 'INSERT',
        check: `${own} AND status = 'issued'`,
      });
      await pg.dropPolicy(qi, tx, 'subscription_payments', 'tenant_isolation');
      await pg.createPolicy(qi, tx, 'subscription_payments', 'pay_sel', {
        command: 'SELECT',
        using: own,
      });
      await pg.createPolicy(qi, tx, 'subscription_payments', 'pay_ins', {
        command: 'INSERT',
        check: `${own} AND status IN ('created','pending_verification')`,
      });
      await pg.createPolicy(qi, tx, 'subscription_payments', 'pay_upd', {
        command: 'UPDATE',
        using: own,
        check: `${own} AND status IN ('created','pending_verification')`,
      });
      await pg.dropPolicy(qi, tx, 'manual_payment_requests', 'tenant_isolation');
      await pg.createPolicy(qi, tx, 'manual_payment_requests', 'mpr_sel', {
        command: 'SELECT',
        using: own,
      });
      await pg.createPolicy(qi, tx, 'manual_payment_requests', 'mpr_ins', {
        command: 'INSERT',
        check: `${own} AND status = 'pending'`,
      });

      const G = pg.sqlGrant;
      await pg.ifRoleExists(qi, tx, 'hms_platform', [
        `GRANT SELECT ON ALL TABLES IN SCHEMA ${schema} TO hms_platform`,
        G('INSERT, UPDATE, DELETE', 'plans, plan_features', 'hms_platform'),
        G(
          'INSERT, UPDATE',
          'organization_subscriptions, subscription_invoices, subscription_payments, manual_payment_requests, webhook_events',
          'hms_platform',
        ),
        G('INSERT', 'subscription_history, payment_transactions, file_assets', 'hms_platform'),
        G('UPDATE (status, authz_version, updated_at)', 'organizations', 'hms_platform'),
        G('EXECUTE', 'FUNCTION next_sequence(uuid, text, text)', 'hms_platform'),
      ]);
    });
  },
  async down(qi) {
    for (const t of [
      'file_assets',
      'number_sequences',
      'webhook_events',
      'payment_transactions',
      'manual_payment_requests',
      'subscription_payments',
      'subscription_invoices',
      'subscription_history',
      'organization_subscriptions',
      'plan_features',
      'plans',
    ])
      await qi.dropTable(t, { cascade: true });
    await qi.sequelize.transaction(async (tx) => {
      for (const f of ['next_sequence(uuid, text, text)', 'hms_invoice_guard()', 'hms_no_delete()'])
        await pg.dropFunction(qi, tx, f);
    });
  },
};
