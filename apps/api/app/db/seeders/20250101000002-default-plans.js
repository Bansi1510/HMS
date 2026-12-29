'use strict';
// Default subscription plans. Prices are PLACEHOLDERS; the Super Admin edits them in the platform console. Idempotent (skips existing codes).
const optional = (...on) => Object.fromEntries(['mess', 'security', 'staff', 'maintenance', 'inventory', 'communication'].map((g) => [`group.${g}`, on.includes(g)]));
const PLANS = [
  { code: 'starter', name: 'Starter', m: 999, y: 9990, trial: 0, def: false, sort: 10, f: { max_branches: 1, max_hostels: 2, max_beds: 100, max_students: 100, max_staff: 10, max_users: 10, storage_mb: 1024, ...optional() } },
  { code: 'standard', name: 'Standard', m: 2499, y: 24990, trial: 14, def: true, sort: 20, f: { max_branches: 3, max_hostels: 10, max_beds: 500, max_students: 500, max_staff: 50, max_users: 40, storage_mb: 5120, ...optional('mess', 'security', 'staff') } },
  { code: 'premium', name: 'Premium', m: 4999, y: 49990, trial: 0, def: false, sort: 30, f: { max_branches: null, max_hostels: null, max_beds: null, max_students: null, max_staff: null, max_users: null, storage_mb: 20480, ...optional('mess', 'security', 'staff', 'maintenance', 'inventory', 'communication') } },
];
module.exports = {
  async up(qi) {
    const sq = qi.sequelize;
    await sq.transaction(async (transaction) => {
      for (const p of PLANS) {
        const [rows] = await sq.query(
          `INSERT INTO plans (code, name, price_monthly, price_yearly, trial_days, is_trial_default, sort_order) VALUES (:code,:name,:m,:y,:trial,:def,:sort)
           ON CONFLICT (code) DO NOTHING RETURNING id`, { replacements: p, transaction });
        if (!rows.length) continue; // already present
        for (const [k, v] of Object.entries(p.f)) {
          const flag = typeof v === 'boolean';
          await sq.query('INSERT INTO plan_features (plan_id, feature_key, kind, bool_value, int_value) VALUES (:pid,:k,:kind,:b,:i)',
            { replacements: { pid: rows[0].id, k, kind: flag ? 'flag' : 'limit', b: flag ? v : null, i: flag ? null : v }, transaction });
        }
      }
    });
  },
  async down() { /* plans are referenced by subscriptions and invoices; never removed by a seeder */ },
};
