'use strict';
const h = require('../migrationHelpers');
const { Op, literal, id, uuid, str, date, num, createdAt, updatedAt, orgId, createdBy, pg } = h;
// fee_invoices (+ lines). Amounts and lines are immutable: only paid_amount / status move, and only forward through a guard.
// A wrong invoice is cancelled (never edited) and re-issued.
const fk = (field, table) => ({ fields: ['organization_id', field], table });
module.exports = {
  async up(qi) {
    await qi.sequelize.transaction(async (tx) => {
      await h.tenantTable(
        qi,
        tx,
        'fee_invoices',
        {
          invoice_no: str(30, { required: true }),
          student_id: uuid({ required: true }),
          hostel_id: uuid(),
          kind: str(10, { required: true, default: 'manual' }),
          period: str(7),
          due_date: date({ required: true }),
          total: num(12, 2, { required: true }),
          paid_amount: num(12, 2, { required: true, default: 0 }),
          status: str(10, { required: true, default: 'open' }),
          cancel_reason: str(300),
          created_by: createdBy,
          created_at: createdAt,
          updated_at: updatedAt,
        },
        {
          checks: [
            ['kind', ['rent', 'manual']],
            ['status', ['open', 'partial', 'paid', 'cancelled']],
            { fields: ['total'], where: { total: { [Op.gt]: 0 } } },
            { fields: ['paid_amount'], where: { paid_amount: { [Op.gte]: 0 } } },
            {
              fields: ['paid_amount', 'total'],
              where: { paid_amount: { [Op.lte]: literal('total') } },
            },
          ],
          fks: [fk('student_id', 'students'), fk('hostel_id', 'hostels')],
        },
      );
      await h.index(
        qi,
        tx,
        'fee_invoices',
        'fee_invoices_no_uq',
        ['organization_id', 'invoice_no'],
        { unique: true },
      );
      // one live rent invoice per student per month (makes monthly generation idempotent)
      await h.index(
        qi,
        tx,
        'fee_invoices',
        'fee_invoices_rent_period_uq',
        ['organization_id', 'student_id', 'period'],
        { unique: true, where: { kind: 'rent', status: { [Op.ne]: 'cancelled' } } },
      );
      await h.index(qi, tx, 'fee_invoices', 'fee_invoices_student_idx', [
        'organization_id',
        'student_id',
        'status',
      ]);
      await h.index(qi, tx, 'fee_invoices', 'fee_invoices_list_idx', [
        'organization_id',
        'hostel_id',
        h.desc('created_at'),
      ]);
      await h.fnCreate(qi, tx, {
        name: 'hms_fee_invoice_guard',
        returns: 'trigger',
        language: 'plpgsql',
        body: `BEGIN
          IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'DELETE on fee_invoices is not allowed'; END IF;
          IF OLD.status = 'cancelled' THEN RAISE EXCEPTION 'invoice % is cancelled', OLD.invoice_no; END IF;
          IF NEW.organization_id <> OLD.organization_id OR NEW.student_id <> OLD.student_id OR NEW.invoice_no <> OLD.invoice_no
             OR NEW.total <> OLD.total OR NEW.kind <> OLD.kind OR NEW.due_date <> OLD.due_date
             OR NEW.period IS DISTINCT FROM OLD.period OR NEW.hostel_id IS DISTINCT FROM OLD.hostel_id THEN
            RAISE EXCEPTION 'invoice amounts and identity are immutable'; END IF;
          IF NEW.status = 'cancelled' AND OLD.paid_amount > 0 THEN RAISE EXCEPTION 'refund the payments before cancelling this invoice'; END IF;
          RETURN NEW; END`,
      });
      await h.trigger(
        qi,
        tx,
        'fee_invoices',
        'trg_fee_invoice_guard',
        'before',
        ['update', 'delete'],
        'hms_fee_invoice_guard',
      );
      await h.addUpdatedAtTrigger(qi, 'fee_invoices', tx);
      await h.enableTenantRls(qi, 'fee_invoices', tx);

      await h.table(
        qi,
        tx,
        'fee_invoice_lines',
        {
          id,
          organization_id: orgId,
          invoice_id: uuid({ required: true }),
          category_id: uuid(),
          description: str(200, { required: true }),
          amount: num(12, 2, { required: true }),
          fine_id: uuid(),
          created_at: createdAt,
        },
        {
          checks: [{ fields: ['amount'], where: { amount: { [Op.gt]: 0 } } }],
          fks: [fk('invoice_id', 'fee_invoices'), fk('category_id', 'fee_categories')],
        },
      );
      await h.index(qi, tx, 'fee_invoice_lines', 'fee_invoice_lines_idx', [
        'organization_id',
        'invoice_id',
      ]);
      await h.makeImmutable(qi, 'fee_invoice_lines', tx);
      await pg.revoke(qi, tx, 'UPDATE, DELETE', 'fee_invoice_lines', 'hms_app');
      await h.enableTenantRls(qi, 'fee_invoice_lines', tx);
    });
  },
  async down(qi) {
    await qi.dropTable('fee_invoice_lines', { cascade: true });
    await qi.dropTable('fee_invoices', { cascade: true });
    await qi.sequelize.transaction((tx) => pg.dropFunction(qi, tx, 'hms_fee_invoice_guard()'));
  },
};
