module.exports = (v1) => {
  v1.use('/auth', require('./modules/auth/auth.routes'));
  v1.use('/rbac', require('./modules/rbac/rbac.routes'));
  v1.use('/organizations', require('./modules/organizations/org.routes'));
  v1.use('/subscription', require('./modules/billing/subscription.routes'));
  v1.use('/webhooks', require('./modules/billing/webhooks.routes'));
  // Super Admin realm: separate token audience/secret + DB role. Tenant tokens never work here.
  v1.use('/platform', require('./modules/platform/platform.routes'));
  v1.use(require('./modules/infrastructure/infra.routes')); // hostel infrastructure (paths declared inside)
  v1.use(require('./modules/students/students.routes')); // students, guardians, admissions, documents
  v1.use(require('./modules/allocation/allocation.routes'));
  v1.use(require('./modules/dashboard/dashboard.routes')); // role-filtered dashboard insights
};
