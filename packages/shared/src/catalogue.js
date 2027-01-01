// System permission catalogue: GROUP -> MODULE -> RIGHTS. Synced into the DB (platform rows,
// organization_id NULL) by apps/api/scripts/syncCatalogue.js. Being listed here does NOT make a
// right enforceable; only modules listed in permissions.js IMPLEMENTED_MODULES are.
const STD = ['view', 'add', 'edit', 'delete', 'export', 'print'];
const VIEW = ['view'];
// One right per dashboard insight (dashboard.view only opens the page; each insight needs its own right).
const DASHBOARD_INSIGHTS = [
  'occupancy',
  'students',
  'attendance',
  'leave',
  'finance',
  'mess',
  'visitors',
  'staff',
  'maintenance',
  'inventory',
  'subscription',
  'activity',
];
// `gate`: the plan-feature group that controls this module when it is listed under another group (e.g. Master Setup).
const m = (code, name, route, actions = STD, icon, gate) => ({
  code,
  name,
  route,
  actions,
  icon: icon || code,
  ...(gate ? { gate } : {}),
});

const GROUPS = [
  {
    code: 'dashboard',
    name: 'Dashboard',
    icon: 'dashboard',
    modules: [
      m('dashboard', 'Dashboard', '/dashboard', [
        'view',
        ...DASHBOARD_INSIGHTS.map((i) => `view_${i}`),
      ]),
    ],
  },
  {
    code: 'infrastructure',
    name: 'Hostel Infrastructure',
    icon: 'building',
    modules: [
      m('hostel', 'Hostels', '/hostels'),
      m('building', 'Buildings', '/buildings'),
      m('floor', 'Floors', '/floors'),
      m('room', 'Rooms', '/rooms'),
      m('bed', 'Beds', '/beds'),
    ],
  },
  {
    code: 'students',
    name: 'Students',
    icon: 'users',
    modules: [
      m('student', 'Students', '/students', [...STD, 'approve', 'reject']),
      m('student_admission', 'Admissions', '/admissions', [...STD, 'approve', 'reject', 'cancel']),
      m('guardian', 'Guardians', '/guardians'),
      m('student_document', 'Student Documents', '/student-documents', [
        ...STD,
        'verify_documents',
      ]),
    ],
  },
  {
    code: 'allocation',
    name: 'Allocation',
    icon: 'bed',
    modules: [
      m('allocation', 'Room Allocation', '/allocations', [
        'view',
        'add',
        'edit',
        'cancel',
        'export',
        'allocate_bed',
        'transfer_student',
        'vacate_student',
      ]),
      m('deposit', 'Security Deposits', '/deposits', [
        'view',
        'add',
        'edit',
        'export',
        'refund_payment',
      ]),
    ],
  },
  {
    code: 'finance',
    name: 'Finance',
    icon: 'wallet',
    modules: [
      m('fee_invoice', 'Fee Invoices', '/fees/invoices', [...STD, 'cancel']),
      m('fee_payment', 'Fee Payments', '/fees/payments', [
        'view',
        'add',
        'export',
        'print',
        'collect_payment',
        'refund_payment',
        'cancel',
      ]),
      m('fine', 'Fines', '/fees/fines', [...STD, 'waive_fine']),
      m('expense', 'Expenses', '/expenses', [...STD, 'approve', 'reject']),
      m('ledger', 'Money Ledger', '/finance/ledger', ['view', 'export', 'print']),
    ],
  },
  {
    code: 'attendance',
    name: 'Attendance & Leave',
    icon: 'calendar-check',
    modules: [
      m('attendance', 'Attendance', '/attendance', ['view', 'add', 'edit', 'export', 'print']),
      m('leave', 'Leave', '/leaves', [
        'view',
        'add',
        'edit',
        'cancel',
        'approve',
        'reject',
        'export',
      ]),
    ],
  },
  {
    code: 'mess',
    name: 'Mess',
    icon: 'utensils',
    modules: [
      m('mess_menu', 'Menus', '/mess/menus'),
      m('mess_subscription', 'Mess Subscriptions', '/mess/subscriptions'),
      m('mess_attendance', 'Mess Attendance', '/mess/attendance', [
        'view',
        'add',
        'edit',
        'export',
      ]),
      m('mess_expense', 'Mess Expenses', '/mess/expenses'),
      m('mess_feedback', 'Mess Feedback', '/mess/feedback', ['view', 'add', 'export']),
    ],
  },
  {
    code: 'security',
    name: 'Security',
    icon: 'door',
    modules: [
      m('visitor', 'Visitors', '/visitors', [...STD, 'approve', 'reject']),
      m('security_incident', 'Incidents', '/incidents'),
    ],
  },
  {
    code: 'maintenance',
    name: 'Maintenance',
    icon: 'wrench',
    modules: [
      m('complaint', 'Complaints', '/complaints', [...STD, 'cancel']),
      m('maintenance_request', 'Maintenance', '/maintenance', [...STD, 'approve', 'cancel']),
    ],
  },
  {
    code: 'staff',
    name: 'Staff',
    icon: 'id-card',
    modules: [
      m('staff', 'Staff', '/staff'),
      m('staff_attendance', 'Staff Attendance', '/staff/attendance', [
        'view',
        'add',
        'edit',
        'export',
      ]),
      m('salary', 'Salary', '/staff/salary', [...STD, 'approve']),
    ],
  },
  {
    code: 'inventory',
    name: 'Inventory',
    icon: 'boxes',
    modules: [
      m('inventory_item', 'Items & Stock', '/inventory'),
      m('asset', 'Assets', '/assets'),
      m('purchase_order', 'Purchase Orders', '/purchase-orders', [...STD, 'approve', 'cancel']),
    ],
  },
  {
    code: 'communication',
    name: 'Communication',
    icon: 'bell',
    modules: [m('announcement', 'Announcements', '/announcements')],
  },
  {
    code: 'reports',
    name: 'Reports',
    icon: 'chart',
    modules: [m('report', 'Reports', '/reports', ['view', 'export', 'print'])],
  },
  {
    code: 'administration',
    name: 'Administration',
    icon: 'shield',
    modules: [
      m('role', 'Roles & Rights', '/admin/roles', [
        'view',
        'add',
        'edit',
        'delete',
        'export',
        'assign_permission',
      ]),
      m('user_role', 'User Roles', '/admin/user-roles', ['view', 'add', 'delete']),
      m('audit_log', 'Audit Logs', '/admin/audit-logs', ['view', 'export']),
      m('file', 'File Management', '/admin/files', ['view', 'add', 'delete']),
      m('org_user', 'Users', '/admin/users', ['view', 'add', 'edit', 'delete']),
    ],
  },
  {
    code: 'subscription',
    name: 'Subscription',
    icon: 'credit-card',
    modules: [
      m('subscription', 'My Subscription', '/subscription', ['view', 'add', 'edit', 'cancel']),
      m('subscription_invoice', 'Subscription Invoices', '/subscription/invoices', [
        'view',
        'print',
        'export',
      ]),
      m('subscription_payment', 'Subscription Payments', '/subscription/payments', [
        'view',
        'add',
        'export',
      ]),
    ],
  },
  {
    code: 'master',
    name: 'Master Setup',
    icon: 'lucide:database',
    modules: [
      m('permission_group', 'Permission Groups', '/admin/permission-groups', [
        'view',
        'add',
        'edit',
        'delete',
      ]),
      m('permission_module', 'Permission Modules', '/admin/permission-modules', [
        'view',
        'add',
        'edit',
        'delete',
      ]),
      m('permission_right', 'Permission Rights', '/admin/permission-rights', [
        'view',
        'add',
        'edit',
        'delete',
      ]),
      m('branch', 'Branches', '/admin/branches'),
      m('room_type', 'Room Types', '/room-types'),
      m('facility', 'Facilities', '/facilities'),
      m('fee_category', 'Fee Categories', '/fees/categories'),
      m('fee_structure', 'Fee Structures', '/fees/structures'),
      m('mess_plan', 'Mess Plans', '/mess/plans', STD, undefined, 'mess'),
      m('shift', 'Shifts', '/staff/shifts', STD, undefined, 'staff'),
      m('vendor', 'Vendors', '/vendors', STD, undefined, 'inventory'),
      m(
        'notification_template',
        'Templates',
        '/communication/templates',
        STD,
        undefined,
        'communication',
      ),
    ],
  },
  {
    code: 'settings',
    name: 'Settings',
    icon: 'lucide:settings',
    modules: [
      m('organization', 'Organization Profile', '/admin/organization', ['view', 'edit']),
      m('org_setting', 'Settings', '/admin/settings', ['view', 'edit']),
      m('menu_order', 'Menu Order', '/admin/menu-order', ['view', 'edit']),
    ],
  },
];

// Reserved namespace: orgs can never create or be granted these.
const RESERVED_PREFIXES = ['platform'];
const allKeys = () =>
  GROUPS.flatMap((g) => g.modules.flatMap((x) => x.actions.map((a) => `${x.code}.${a}`)));
const moduleActions = (code) =>
  GROUPS.flatMap((g) => g.modules).find((x) => x.code === code)?.actions || null;

module.exports = { GROUPS, STD, DASHBOARD_INSIGHTS, RESERVED_PREFIXES, allKeys, moduleActions };

// ---- plan gating helpers (used by API + web) ----
// Groups every plan includes. All other groups need a `group.<code>` flag on the plan (default deny).
const ALWAYS_ON_GROUPS = [
  'dashboard',
  'administration',
  'subscription',
  'infrastructure',
  'students',
  'allocation',
  'finance',
  'attendance',
  'reports',
  'master',
  'settings',
];
// Plan gate of a module: its own `gate` group when set, else the group it is listed under.
const groupOfModule = (moduleCode) => {
  for (const g of GROUPS) {
    const mod = g.modules.find((x) => x.code === moduleCode);
    if (mod) return mod.gate || g.code;
  }
  return null;
};
const LIMIT_KEYS = [
  'max_branches',
  'max_hostels',
  'max_beds',
  'max_students',
  'max_staff',
  'max_users',
  'storage_mb',
];
module.exports.ALWAYS_ON_GROUPS = ALWAYS_ON_GROUPS;
module.exports.groupOfModule = groupOfModule;
module.exports.LIMIT_KEYS = LIMIT_KEYS;
