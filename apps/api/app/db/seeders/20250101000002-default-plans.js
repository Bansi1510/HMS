'use strict';
// Default subscription plans (Sequelize models). Prices are PLACEHOLDERS; the Super Admin edits them in the platform console. Idempotent (skips existing codes).
const optional = (...on) =>
  Object.fromEntries(
    ['mess', 'security', 'staff', 'maintenance', 'inventory', 'communication'].map((g) => [
      `group.${g}`,
      on.includes(g),
    ]),
  );
const PLANS = [
  {
    code: 'starter',
    name: 'Starter',
    m: 999,
    y: 9990,
    trial: 0,
    def: false,
    sort: 10,
    f: {
      max_branches: 1,
      max_hostels: 2,
      max_beds: 100,
      max_students: 100,
      max_staff: 10,
      max_users: 10,
      storage_mb: 1024,
      ...optional(),
    },
  },
  {
    code: 'standard',
    name: 'Standard',
    m: 2499,
    y: 24990,
    trial: 14,
    def: true,
    sort: 20,
    f: {
      max_branches: 3,
      max_hostels: 10,
      max_beds: 500,
      max_students: 500,
      max_staff: 50,
      max_users: 40,
      storage_mb: 5120,
      ...optional('mess', 'security', 'staff'),
    },
  },
  {
    code: 'premium',
    name: 'Premium',
    m: 4999,
    y: 49990,
    trial: 0,
    def: false,
    sort: 30,
    f: {
      max_branches: null,
      max_hostels: null,
      max_beds: null,
      max_students: null,
      max_staff: null,
      max_users: null,
      storage_mb: 20480,
      ...optional('mess', 'security', 'staff', 'maintenance', 'inventory', 'communication'),
    },
  },
];
module.exports = {
  async up() {
    require('dotenv').config();
    const { connectOwner } = require('../standalone');
    const { sequelize, M } = connectOwner();
    try {
      await sequelize.transaction(async (transaction) => {
        for (const p of PLANS) {
          const [plan, created] = await M.Plan.findOrCreate({
            where: { code: p.code },
            defaults: {
              name: p.name,
              priceMonthly: p.m,
              priceYearly: p.y,
              trialDays: p.trial,
              isTrialDefault: p.def,
              sortOrder: p.sort,
            },
            transaction,
          });
          if (!created) continue; // already present
          await M.PlanFeature.bulkCreate(
            Object.entries(p.f).map(([k, v]) => ({
              planId: plan.id,
              featureKey: k,
              kind: typeof v === 'boolean' ? 'flag' : 'limit',
              boolValue: typeof v === 'boolean' ? v : null,
              intValue: typeof v === 'boolean' ? null : v,
            })),
            { transaction },
          );
        }
      });
    } finally {
      await sequelize.close();
    }
  },
  async down() {
    /* plans are referenced by subscriptions and invoices; never removed by a seeder */
  },
};
