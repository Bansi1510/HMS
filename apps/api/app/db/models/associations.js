// All associations in one place. Applied to every model set (tenant connection and Super Admin connection).
module.exports = (db) => {
  const {
    AuditLog,
    Bed,
    BedAllocation,
    Branch,
    Building,
    DepositTransaction,
    Facility,
    FileAsset,
    Floor,
    Guardian,
    Hostel,
    HostelFacility,
    LoginHistory,
    ManualPaymentRequest,
    MenuOverride,
    NumberSequence,
    Organization,
    OrganizationMember,
    OrganizationSubscription,
    OtpRequest,
    PaymentTransaction,
    PermissionGroup,
    PermissionModule,
    PermissionRight,
    Plan,
    PlanFeature,
    PlatformAdmin,
    PlatformAdminSession,
    PlatformAuditLog,
    RbacAuditLog,
    Role,
    RolePermission,
    Room,
    RoomFacility,
    RoomTransfer,
    RoomType,
    SecurityDeposit,
    Student,
    StudentAdmission,
    StudentDocument,
    StudentGuardian,
    StudentStatusHistory,
    SubscriptionHistory,
    SubscriptionInvoice,
    SubscriptionPayment,
    User,
    UserRole,
    UserSession,
    WebhookEvent,
  } = db;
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
  // ---- Hostel infrastructure ----
  Hostel.hasMany(Building, { foreignKey: 'hostelId', as: 'buildings' });
  Building.belongsTo(Hostel, { foreignKey: 'hostelId', as: 'hostel' });
  Building.hasMany(Floor, { foreignKey: 'buildingId', as: 'floors' });
  Floor.belongsTo(Building, { foreignKey: 'buildingId', as: 'building' });
  Floor.belongsTo(Hostel, { foreignKey: 'hostelId', as: 'hostel' });
  Hostel.hasMany(Room, { foreignKey: 'hostelId', as: 'rooms' });
  Room.belongsTo(Hostel, { foreignKey: 'hostelId', as: 'hostel' });
  Floor.hasMany(Room, { foreignKey: 'floorId', as: 'rooms' });
  Room.belongsTo(Floor, { foreignKey: 'floorId', as: 'floor' });
  Building.hasMany(Room, { foreignKey: 'buildingId', as: 'rooms' });
  Room.belongsTo(Building, { foreignKey: 'buildingId', as: 'building' });
  RoomType.hasMany(Room, { foreignKey: 'roomTypeId', as: 'rooms' });
  Room.belongsTo(RoomType, { foreignKey: 'roomTypeId', as: 'roomType' });
  Room.hasMany(Bed, { foreignKey: 'roomId', as: 'beds' });
  Bed.belongsTo(Room, { foreignKey: 'roomId', as: 'room' });
  Hostel.hasMany(Bed, { foreignKey: 'hostelId', as: 'beds' });
  Bed.belongsTo(Hostel, { foreignKey: 'hostelId', as: 'hostel' });
  Hostel.belongsToMany(Facility, {
    through: HostelFacility,
    foreignKey: 'hostelId',
    otherKey: 'facilityId',
    as: 'facilities',
  });
  Room.belongsToMany(Facility, {
    through: RoomFacility,
    foreignKey: 'roomId',
    otherKey: 'facilityId',
    as: 'facilities',
  });
  // ---- Students ----
  Student.belongsTo(Hostel, { foreignKey: 'hostelId', as: 'hostel' });
  Student.hasMany(StudentStatusHistory, { foreignKey: 'studentId', as: 'history' });
  Student.hasMany(StudentGuardian, { foreignKey: 'studentId', as: 'guardianLinks' });
  StudentGuardian.belongsTo(Student, { foreignKey: 'studentId', as: 'student' });
  Guardian.hasMany(StudentGuardian, { foreignKey: 'guardianId', as: 'links' });
  StudentGuardian.belongsTo(Guardian, { foreignKey: 'guardianId', as: 'guardian' });
  Student.hasMany(StudentDocument, { foreignKey: 'studentId', as: 'documents' });
  StudentDocument.belongsTo(Student, { foreignKey: 'studentId', as: 'student' });
  StudentAdmission.belongsTo(Hostel, { foreignKey: 'hostelId', as: 'hostel' });
  StudentAdmission.belongsTo(RoomType, { foreignKey: 'roomTypeId', as: 'roomType' });
  // ---- Allocation & deposits ----
  BedAllocation.belongsTo(Student, { foreignKey: 'studentId', as: 'student' });
  Student.hasMany(BedAllocation, { foreignKey: 'studentId', as: 'allocations' });
  BedAllocation.belongsTo(Bed, { foreignKey: 'bedId', as: 'bed' });
  BedAllocation.belongsTo(Room, { foreignKey: 'roomId', as: 'room' });
  BedAllocation.belongsTo(Hostel, { foreignKey: 'hostelId', as: 'hostel' });
  RoomTransfer.belongsTo(Student, { foreignKey: 'studentId', as: 'student' });
  RoomTransfer.belongsTo(Bed, { foreignKey: 'fromBedId', as: 'fromBed' });
  RoomTransfer.belongsTo(Bed, { foreignKey: 'toBedId', as: 'toBed' });
  SecurityDeposit.belongsTo(Student, { foreignKey: 'studentId', as: 'student' });
  SecurityDeposit.hasMany(DepositTransaction, { foreignKey: 'depositId', as: 'entries' });
  DepositTransaction.belongsTo(SecurityDeposit, { foreignKey: 'depositId', as: 'deposit' });

  StudentDocument.belongsTo(FileAsset, { foreignKey: 'fileId', as: 'file' });

  Hostel.belongsTo(Organization, { foreignKey: 'organizationId', as: 'organization' });
  Organization.hasMany(Hostel, { foreignKey: 'organizationId', as: 'hostels' });
  Organization.hasMany(OrganizationSubscription, {
    foreignKey: 'organizationId',
    as: 'subscriptions',
  });

  AuditLog.belongsTo(User, { foreignKey: 'actorUserId', as: 'actor' });

  // ---- Billing / platform ----
  Plan.hasMany(PlanFeature, { foreignKey: 'planId', as: 'features' });
  PlanFeature.belongsTo(Plan, { foreignKey: 'planId', as: 'plan' });
  OrganizationSubscription.belongsTo(Plan, { foreignKey: 'planId', as: 'plan' });
  OrganizationSubscription.belongsTo(Plan, { foreignKey: 'pendingPlanId', as: 'pendingPlan' });
  OrganizationSubscription.belongsTo(Organization, {
    foreignKey: 'organizationId',
    as: 'organization',
  });
  SubscriptionInvoice.belongsTo(Plan, { foreignKey: 'planId', as: 'plan' });
  SubscriptionInvoice.belongsTo(Organization, { foreignKey: 'organizationId', as: 'organization' });
  SubscriptionPayment.belongsTo(SubscriptionInvoice, { foreignKey: 'invoiceId', as: 'invoice' });
  SubscriptionPayment.belongsTo(Organization, { foreignKey: 'organizationId', as: 'organization' });
  SubscriptionInvoice.hasMany(SubscriptionPayment, { foreignKey: 'invoiceId', as: 'payments' });
  ManualPaymentRequest.belongsTo(SubscriptionPayment, { foreignKey: 'paymentId', as: 'payment' });
  ManualPaymentRequest.belongsTo(SubscriptionInvoice, { foreignKey: 'invoiceId', as: 'invoice' });
  ManualPaymentRequest.belongsTo(Organization, {
    foreignKey: 'organizationId',
    as: 'organization',
  });
  PlatformAdminSession.belongsTo(PlatformAdmin, { foreignKey: 'adminId', as: 'admin' });
  PlatformAuditLog.belongsTo(PlatformAdmin, { foreignKey: 'adminId', as: 'admin' });
  UserSession.belongsTo(User, { foreignKey: 'userId', as: 'user' });
  Hostel.belongsTo(Branch, { foreignKey: 'branchId', as: 'branch' });
  Branch.hasMany(Hostel, { foreignKey: 'branchId', as: 'hostels' });
  Organization.hasMany(Branch, { foreignKey: 'organizationId', as: 'branches' });
};
