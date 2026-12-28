// All models and ALL associations live here (centralized).
const { DataTypes } = require('sequelize');
const { sequelize } = require('../index');

const id = { type: DataTypes.UUID, primaryKey: true, defaultValue: DataTypes.UUIDV4 };

const User = sequelize.define('User', {
  id, mobile: { type: DataTypes.STRING(20), allowNull: false }, name: DataTypes.STRING(150),
  email: DataTypes.STRING(255), status: { type: DataTypes.STRING(20), defaultValue: 'active' },
  authzVersion: { type: DataTypes.INTEGER, defaultValue: 1, field: 'authz_version' },
  lastLoginAt: { type: DataTypes.DATE, field: 'last_login_at' },
}, { tableName: 'users', paranoid: true, deletedAt: 'deleted_at' });

const Organization = sequelize.define('Organization', {
  id, name: { type: DataTypes.STRING(200), allowNull: false }, slug: { type: DataTypes.STRING(80), allowNull: false },
  status: { type: DataTypes.STRING(20), defaultValue: 'pending' },
  ownerUserId: { type: DataTypes.UUID, field: 'owner_user_id' },
  timezone: DataTypes.STRING(60), currency: DataTypes.CHAR(3), settings: DataTypes.JSONB,
  email: DataTypes.STRING(255), phone: DataTypes.STRING(20), address: DataTypes.TEXT, city: DataTypes.STRING(100), state: DataTypes.STRING(100), pincode: DataTypes.STRING(10),
  authzVersion: { type: DataTypes.INTEGER, defaultValue: 1, field: 'authz_version' },
}, { tableName: 'organizations', paranoid: true, deletedAt: 'deleted_at' });

const OrganizationMember = sequelize.define('OrganizationMember', {
  id, organizationId: { type: DataTypes.UUID, allowNull: false, field: 'organization_id' },
  userId: { type: DataTypes.UUID, allowNull: false, field: 'user_id' },
  memberType: { type: DataTypes.STRING(20), allowNull: false, field: 'member_type' },
  status: { type: DataTypes.STRING(20), defaultValue: 'active' },
  joinedAt: { type: DataTypes.DATE, field: 'joined_at' }, authzVersion: { type: DataTypes.INTEGER, defaultValue: 1 },
}, { tableName: 'organization_members' });

const AuditLog = sequelize.define('AuditLog', {
  id, organizationId: { type: DataTypes.UUID, allowNull: false, field: 'organization_id' },
  actorUserId: { type: DataTypes.UUID, field: 'actor_user_id' },
  action: { type: DataTypes.STRING(100), allowNull: false }, entity: DataTypes.STRING(80),
  entityId: { type: DataTypes.STRING(64), field: 'entity_id' }, diff: DataTypes.JSONB,
  ip: DataTypes.STRING(64), requestId: { type: DataTypes.STRING(64), field: 'request_id' },
}, { tableName: 'audit_logs', updatedAt: false });

Organization.hasMany(OrganizationMember, { foreignKey: 'organizationId' });
OrganizationMember.belongsTo(Organization, { foreignKey: 'organizationId' });
User.hasMany(OrganizationMember, { foreignKey: 'userId' });
OrganizationMember.belongsTo(User, { foreignKey: 'userId' });
Organization.hasMany(AuditLog, { foreignKey: 'organizationId' });


// ---- RBAC ----
const orgId = { type: DataTypes.UUID, field: 'organization_id' };
const catCols = { organizationId: orgId, sortOrder: { type: DataTypes.INTEGER, defaultValue: 0 }, isActive: { type: DataTypes.BOOLEAN, defaultValue: true }, isSystem: { type: DataTypes.BOOLEAN, defaultValue: false } };
const PermissionGroup = sequelize.define('PermissionGroup', { id, code: DataTypes.STRING(60), name: DataTypes.STRING(120), icon: DataTypes.STRING(60), description: DataTypes.TEXT, ...catCols }, { tableName: 'permission_groups' });
const PermissionModule = sequelize.define('PermissionModule', { id, groupId: DataTypes.UUID, code: DataTypes.STRING(60), name: DataTypes.STRING(120), routePath: DataTypes.STRING(200), icon: DataTypes.STRING(60), description: DataTypes.TEXT, ...catCols }, { tableName: 'permission_modules' });
const PermissionRight = sequelize.define('PermissionRight', { id, moduleId: DataTypes.UUID, action: DataTypes.STRING(60), name: DataTypes.STRING(120), isEnforced: { type: DataTypes.BOOLEAN, defaultValue: false }, ...catCols }, { tableName: 'permission_rights' });
const Role = sequelize.define('Role', { id, organizationId: { type: DataTypes.UUID, allowNull: false, field: 'organization_id' }, code: DataTypes.STRING(60), name: DataTypes.STRING(120), description: DataTypes.TEXT, isSystem: { type: DataTypes.BOOLEAN, defaultValue: false }, isProtected: { type: DataTypes.BOOLEAN, defaultValue: false }, grantsAll: { type: DataTypes.BOOLEAN, defaultValue: false }, isActive: { type: DataTypes.BOOLEAN, defaultValue: true }, clonedFromRoleId: DataTypes.UUID, createdBy: DataTypes.UUID }, { tableName: 'roles' });
const RolePermission = sequelize.define('RolePermission', { id, organizationId: { type: DataTypes.UUID, allowNull: false, field: 'organization_id' }, roleId: DataTypes.UUID, rightId: DataTypes.UUID, grantedBy: DataTypes.UUID, grantedAt: { type: DataTypes.DATE, defaultValue: DataTypes.NOW } }, { tableName: 'role_permissions', timestamps: false });
const UserRole = sequelize.define('UserRole', { id, organizationId: { type: DataTypes.UUID, allowNull: false, field: 'organization_id' }, membershipId: DataTypes.UUID, roleId: DataTypes.UUID, hostelId: DataTypes.UUID, startsAt: { type: DataTypes.DATE, defaultValue: DataTypes.NOW }, endsAt: DataTypes.DATE, assignedBy: DataTypes.UUID, assignedAt: { type: DataTypes.DATE, defaultValue: DataTypes.NOW }, revokedAt: DataTypes.DATE, revokedBy: DataTypes.UUID }, { tableName: 'user_roles', timestamps: false });
const RbacAuditLog = sequelize.define('RbacAuditLog', { id, organizationId: { type: DataTypes.UUID, allowNull: false, field: 'organization_id' }, actorUserId: DataTypes.UUID, action: DataTypes.STRING(60), entity: DataTypes.STRING(40), entityId: DataTypes.UUID, before: DataTypes.JSONB, after: DataTypes.JSONB }, { tableName: 'rbac_audit_logs', updatedAt: false });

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
