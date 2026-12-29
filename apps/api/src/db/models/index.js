// Model registry: one file per model (*.model.js); all associations live here.
const { sequelize } = require('../index');
const User = require('./user.model');
const Organization = require('./organization.model');
const OrganizationMember = require('./organization-member.model');
const AuditLog = require('./audit-log.model');
const PermissionGroup = require('./permission-group.model');
const PermissionModule = require('./permission-module.model');
const PermissionRight = require('./permission-right.model');
const Role = require('./role.model');
const RolePermission = require('./role-permission.model');
const UserRole = require('./user-role.model');
const RbacAuditLog = require('./rbac-audit-log.model');

Organization.hasMany(OrganizationMember, { foreignKey: 'organizationId' });
OrganizationMember.belongsTo(Organization, { foreignKey: 'organizationId' });
User.hasMany(OrganizationMember, { foreignKey: 'userId' });
OrganizationMember.belongsTo(User, { foreignKey: 'userId' });
Organization.hasMany(AuditLog, { foreignKey: 'organizationId' });
PermissionGroup.hasMany(PermissionModule, { foreignKey: 'groupId', as: 'modules' });
PermissionModule.belongsTo(PermissionGroup, { foreignKey: 'groupId', as: 'group' });
PermissionModule.hasMany(PermissionRight, { foreignKey: 'moduleId', as: 'rights' });
PermissionRight.belongsTo(PermissionModule, { foreignKey: 'moduleId', as: 'module' });
Role.hasMany(RolePermission, { foreignKey: 'roleId', as: 'permissions' });
RolePermission.belongsTo(Role, { foreignKey: 'roleId' });
RolePermission.belongsTo(PermissionRight, { foreignKey: 'rightId', as: 'right' });
UserRole.belongsTo(Role, { foreignKey: 'roleId', as: 'role' });
UserRole.belongsTo(OrganizationMember, { foreignKey: 'membershipId', as: 'membership' });
OrganizationMember.hasMany(UserRole, { foreignKey: 'membershipId', as: 'userRoles' });

module.exports = { sequelize, User, Organization, OrganizationMember, AuditLog, PermissionGroup, PermissionModule, PermissionRight, Role, RolePermission, UserRole, RbacAuditLog };
