module.exports = (v1) => {
  v1.use('/auth', require('./modules/auth/auth.routes'));
  v1.use('/rbac', require('./modules/rbac/rbac.routes'));
  v1.use('/organizations', require('./modules/organizations/org.routes'));
};
