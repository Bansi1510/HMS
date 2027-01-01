module.exports = (v1) => {
  v1.use('/auth', require('./routes_controller/auth/auth.routes'));
  v1.use('/rbac', require('./routes_controller/rbac/rbac.routes'));
  v1.use('/organizations', require('./routes_controller/organizations/org.routes'));
  v1.use('/subscription', require('./routes_controller/billing/subscription.routes'));
  v1.use('/webhooks', require('./routes_controller/billing/webhooks.routes'));
  // Super Admin realm: separate token audience/secret + DB role. Tenant tokens never work here.
  v1.use('/platform', require('./routes_controller/platform/platform.routes'));
  v1.use(require('./routes_controller/infrastructure/infra.routes')); // hostel infrastructure (paths declared inside)
  v1.use(require('./routes_controller/students/students.routes')); // students, guardians, admissions, documents
  v1.use(require('./routes_controller/allocation/allocation.routes'));
  v1.use(require('./routes_controller/finance/finance.routes'));
  v1.use(require('./routes_controller/attendance/attendance.routes'));
  v1.use(require('./routes_controller/mess/mess.routes'));
  v1.use(require('./routes_controller/staff/staff.routes'));
  v1.use(require('./routes_controller/complaints/complaints.routes'));
  v1.use(require('./routes_controller/maintenance/maintenance.routes'));
  v1.use(require('./routes_controller/inventory/inventory.routes'));
  v1.use(require('./routes_controller/vendors/vendors.routes'));
  v1.use(require('./routes_controller/assets/assets.routes'));
  v1.use(require('./routes_controller/purchase_orders/purchase-orders.routes'));
  v1.use(require('./routes_controller/visitors/visitors.routes'));
  v1.use(require('./routes_controller/dependents/dependents.routes')); // safe-delete preflight
  v1.use(require('./routes_controller/audit/audit.routes')); // per-hostel activity audit log
  v1.use(require('./routes_controller/dashboard/dashboard.routes')); // role-filtered dashboard insights
};
