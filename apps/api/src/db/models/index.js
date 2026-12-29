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

const Facility = require('./facility.model');
const RoomType = require('./room-type.model');
const Hostel = require('./hostel.model');
const Building = require('./building.model');
const Floor = require('./floor.model');
const Room = require('./room.model');
const Bed = require('./bed.model');
const HostelFacility = require('./hostel-facility.model');
const RoomFacility = require('./room-facility.model');
const Student = require('./student.model');
const StudentStatusHistory = require('./student-status-history.model');
const Guardian = require('./guardian.model');
const StudentGuardian = require('./student-guardian.model');
const StudentAdmission = require('./student-admission.model');
const StudentDocument = require('./student-document.model');
const BedAllocation = require('./bed-allocation.model');
const RoomTransfer = require('./room-transfer.model');
const SecurityDeposit = require('./security-deposit.model');
const DepositTransaction = require('./deposit-transaction.model');

// ---- Hostel infrastructure ----
Hostel.hasMany(Building, { foreignKey: 'hostelId', as: 'buildings' }); Building.belongsTo(Hostel, { foreignKey: 'hostelId', as: 'hostel' });
Building.hasMany(Floor, { foreignKey: 'buildingId', as: 'floors' }); Floor.belongsTo(Building, { foreignKey: 'buildingId', as: 'building' });
Floor.belongsTo(Hostel, { foreignKey: 'hostelId', as: 'hostel' });
Hostel.hasMany(Room, { foreignKey: 'hostelId', as: 'rooms' }); Room.belongsTo(Hostel, { foreignKey: 'hostelId', as: 'hostel' });
Floor.hasMany(Room, { foreignKey: 'floorId', as: 'rooms' }); Room.belongsTo(Floor, { foreignKey: 'floorId', as: 'floor' });
Building.hasMany(Room, { foreignKey: 'buildingId', as: 'rooms' }); Room.belongsTo(Building, { foreignKey: 'buildingId', as: 'building' });
RoomType.hasMany(Room, { foreignKey: 'roomTypeId', as: 'rooms' }); Room.belongsTo(RoomType, { foreignKey: 'roomTypeId', as: 'roomType' });
Room.hasMany(Bed, { foreignKey: 'roomId', as: 'beds' }); Bed.belongsTo(Room, { foreignKey: 'roomId', as: 'room' });
Hostel.hasMany(Bed, { foreignKey: 'hostelId', as: 'beds' }); Bed.belongsTo(Hostel, { foreignKey: 'hostelId', as: 'hostel' });
Hostel.belongsToMany(Facility, { through: HostelFacility, foreignKey: 'hostelId', otherKey: 'facilityId', as: 'facilities' });
Room.belongsToMany(Facility, { through: RoomFacility, foreignKey: 'roomId', otherKey: 'facilityId', as: 'facilities' });

// ---- Students ----
Student.belongsTo(Hostel, { foreignKey: 'hostelId', as: 'hostel' });
Student.hasMany(StudentStatusHistory, { foreignKey: 'studentId', as: 'history' });
Student.hasMany(StudentGuardian, { foreignKey: 'studentId', as: 'guardianLinks' }); StudentGuardian.belongsTo(Student, { foreignKey: 'studentId', as: 'student' });
Guardian.hasMany(StudentGuardian, { foreignKey: 'guardianId', as: 'links' }); StudentGuardian.belongsTo(Guardian, { foreignKey: 'guardianId', as: 'guardian' });
Student.hasMany(StudentDocument, { foreignKey: 'studentId', as: 'documents' }); StudentDocument.belongsTo(Student, { foreignKey: 'studentId', as: 'student' });
StudentAdmission.belongsTo(Hostel, { foreignKey: 'hostelId', as: 'hostel' }); StudentAdmission.belongsTo(RoomType, { foreignKey: 'roomTypeId', as: 'roomType' });

// ---- Allocation & deposits ----
BedAllocation.belongsTo(Student, { foreignKey: 'studentId', as: 'student' }); Student.hasMany(BedAllocation, { foreignKey: 'studentId', as: 'allocations' });
BedAllocation.belongsTo(Bed, { foreignKey: 'bedId', as: 'bed' }); BedAllocation.belongsTo(Room, { foreignKey: 'roomId', as: 'room' }); BedAllocation.belongsTo(Hostel, { foreignKey: 'hostelId', as: 'hostel' });
RoomTransfer.belongsTo(Student, { foreignKey: 'studentId', as: 'student' }); RoomTransfer.belongsTo(Bed, { foreignKey: 'fromBedId', as: 'fromBed' }); RoomTransfer.belongsTo(Bed, { foreignKey: 'toBedId', as: 'toBed' });
SecurityDeposit.belongsTo(Student, { foreignKey: 'studentId', as: 'student' }); SecurityDeposit.hasMany(DepositTransaction, { foreignKey: 'depositId', as: 'entries' }); DepositTransaction.belongsTo(SecurityDeposit, { foreignKey: 'depositId', as: 'deposit' });

module.exports = { sequelize, User, Organization, OrganizationMember, AuditLog, PermissionGroup, PermissionModule, PermissionRight, Role, RolePermission, UserRole, RbacAuditLog, Facility, RoomType, Hostel, Building, Floor, Room, Bed, HostelFacility, RoomFacility, Student, StudentStatusHistory, Guardian, StudentGuardian, StudentAdmission, StudentDocument, BedAllocation, RoomTransfer, SecurityDeposit, DepositTransaction };
