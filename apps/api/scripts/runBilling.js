// Billing housekeeping: run from cron / a scheduler (e.g. every 15 minutes). Safe to run any time, as often as you like.
//   node scripts/runBilling.js
require('dotenv').config();
const payments = require('../app/routes_controller/billing/payments.platform');
const { platformDb } = require('../app/db/platform');
(async () => {
  if (!platformDb) {
    console.error('PLATFORM_DATABASE_URL is not set');
    process.exit(1);
  }
  const lifecycle = await payments.runLifecycle();
  const reconcile = await payments.reconcileRazorpay();
  console.log(JSON.stringify({ lifecycle, reconcile }));
  await platformDb.close();
})().catch((e) => {
  console.error('billing run failed:', e.message);
  process.exit(1);
});
