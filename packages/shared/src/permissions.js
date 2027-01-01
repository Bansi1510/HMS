// Code-side permission registry: a permission key is ENFORCEABLE only if its module is listed in
// IMPLEMENTED_MODULES (i.e. a backend policy/route really uses it) and the action exists in the catalogue.
// Creating a DB right never changes this. Each phase appends the modules it implements.
const { moduleActions, RESERVED_PREFIXES } = require('./catalogue');

const DEFAULT_ACTIONS = [
  'view',
  'add',
  'edit',
  'delete',
  'export',
  'print',
  'approve',
  'reject',
  'cancel',
];
const IMPLEMENTED_MODULES = new Set([
  'staff',
  'staff_attendance',
  'shift',
  'salary',
  'complaint',
  'inventory_item',
  'asset',
  'vendor',
  'purchase_order',
  'maintenance_request',
  'mess_plan',
  'mess_menu',
  'mess_subscription',
  'mess_attendance',
  'visitor',
  'dashboard',
  'audit_log',
  'permission_group',
  'permission_module',
  'permission_right',
  'role',
  'user_role',
  'menu_order',
  'org_setting',
  'organization',
  'branch',
  'org_user',
  'subscription',
  'subscription_invoice',
  'subscription_payment',
  'hostel',
  'building',
  'floor',
  'room_type',
  'room',
  'bed',
  'facility',
  'student',
  'student_admission',
  'guardian',
  'student_document',
  'allocation',
  'deposit',
  'fee_category',
  'fee_structure',
  'fee_invoice',
  'fee_payment',
  'fine',
  'expense',
  'ledger',
  'attendance',
  'leave',
]);
const extra = new Set(); // for tests / dynamic registration

function registerModule(moduleCode, actions) {
  for (const a of actions) extra.add(`${moduleCode}.${a}`);
}
function isReserved(key) {
  return RESERVED_PREFIXES.some((p) => key.startsWith(p));
}
function isRegistered(key) {
  if (typeof key !== 'string' || !key.includes('.')) return false;
  if (extra.has(key)) return true;
  const i = key.lastIndexOf('.');
  const mod = key.slice(0, i);
  const action = key.slice(i + 1);
  if (isReserved(key)) return false;
  return IMPLEMENTED_MODULES.has(mod) && (moduleActions(mod) || []).includes(action);
}
const listRegistered = () =>
  [...IMPLEMENTED_MODULES]
    .flatMap((mod) => moduleActions(mod).map((a) => `${mod}.${a}`))
    .concat([...extra]);

module.exports = {
  DEFAULT_ACTIONS,
  IMPLEMENTED_MODULES,
  registerModule,
  isRegistered,
  isReserved,
  listRegistered,
};
