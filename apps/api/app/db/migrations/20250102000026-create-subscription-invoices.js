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
const gte0 = (f) => ({ fields: [f], where: { [f]: { [Op.gte]: 0 } } });
const money = (o) => num(14, 2, o);
const own = 'organization_id = app_org_id()';
const G = pg.sqlGrant;
// Issued invoices are immutable except issued -> paid|void (+ paid_at). Corrections = new invoice / void. Never deleted.
// Also owns hms_invoice_guard() and hms_no_delete().
module.exports = {
  async up(qi) {
    await qi.sequelize.transaction(async (tx) => {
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
      await h.addUpdatedAtTrigger(qi, 'subscription_invoices', tx);

      await pg.enableRls(qi, tx, 'subscription_invoices');
      await pg.createPolicy(qi, tx, 'subscription_invoices', 'inv_sel', {
        command: 'SELECT',
        using: own,
      });
      await pg.createPolicy(qi, tx, 'subscription_invoices', 'inv_ins', {
        command: 'INSERT',
        check: `${own} AND status = 'issued'`,
      });

      await pg.revoke(qi, tx, 'ALL', 'subscription_invoices', 'hms_app');
      await pg.grant(qi, tx, 'SELECT, INSERT', 'subscription_invoices', 'hms_app');
      await pg.ifRoleExists(qi, tx, 'hms_platform', [
        G('INSERT, UPDATE', 'subscription_invoices', 'hms_platform'),
      ]);
    });
  },
  async down(qi) {
    await qi.dropTable('subscription_invoices', { cascade: true });
    await qi.sequelize.transaction(async (tx) => {
      for (const f of ['hms_invoice_guard()', 'hms_no_delete()']) await pg.dropFunction(qi, tx, f);
    });
  },
};
