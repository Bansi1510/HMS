// Safe delete: what still depends on a record. Nothing is ever cascaded silently: a record with live child data is
// refused (409 HAS_DEPENDENTS, listing each kind with its count) until the user has deleted that child data first.
// Only LIVE rows count (soft-deleted children are already gone). Everything goes through the Sequelize models, inside the
// caller's tenant transaction, and always with organization_id in the where.
const { Op } = require('sequelize');
const models = require('../db/models');
const { AppError, notFound } = require('../../utils/lib/errors');

const RUN = { [Op.in]: ['reserved', 'active'] };

/** dep(Model, foreignKey, plural, singular, { where, permanent }) — permanent: rows that the app never deletes (audit / financial). */
const dep = (model, fk, plural, singular, opts = {}) => ({
  model,
  fk,
  plural,
  singular,
  where: opts.where || {},
  permanent: !!opts.permanent,
});
const inHostel = (model, plural, singular, opts) => dep(model, 'hostelId', plural, singular, opts);

/**
 * entity -> { module (permission module whose `.delete` right guards it), model (the record itself), noun, instead?, deps[] }
 * `instead` is the advice shown when only permanent records block the delete.
 */
const ENTITIES = {
  branch: {
    module: 'branch',
    model: 'Branch',
    noun: 'branch',
    deps: [dep('Hostel', 'branchId', 'hostels', 'hostel')],
  },
  hostel: {
    module: 'hostel',
    model: 'Hostel',
    noun: 'hostel',
    deps: [
      inHostel('Building', 'buildings', 'building'),
      inHostel('Student', 'students', 'student'),
      inHostel('StaffMember', 'staff members', 'staff member'),
      inHostel('Shift', 'shifts', 'shift'),
      inHostel('MessPlan', 'mess plans', 'mess plan'),
      inHostel('FeeStructure', 'fee structures', 'fee structure'),
      inHostel('InventoryItem', 'inventory items', 'inventory item'),
      inHostel('Asset', 'assets', 'asset'),
      inHostel('PurchaseOrder', 'purchase orders', 'purchase order'),
      inHostel('Complaint', 'complaints', 'complaint'),
      inHostel('MaintenanceRequest', 'maintenance requests', 'maintenance request'),
      inHostel('Expense', 'expenses', 'expense'),
      inHostel('Visitor', 'visitor entries', 'visitor entry'),
    ],
  },
  building: {
    module: 'building',
    model: 'Building',
    noun: 'building',
    deps: [
      dep('Floor', 'buildingId', 'floors', 'floor'),
      dep('Room', 'buildingId', 'rooms', 'room'),
    ],
  },
  floor: {
    module: 'floor',
    model: 'Floor',
    noun: 'floor',
    deps: [dep('Room', 'floorId', 'rooms', 'room')],
  },
  room_type: {
    module: 'room_type',
    model: 'RoomType',
    noun: 'room type',
    deps: [
      dep('Room', 'roomTypeId', 'rooms', 'room'),
      dep('FeeStructure', 'roomTypeId', 'fee structures', 'fee structure'),
    ],
  },
  room: {
    module: 'room',
    model: 'Room',
    noun: 'room',
    deps: [
      dep('Bed', 'roomId', 'beds', 'bed'),
      dep('Asset', 'roomId', 'assets', 'asset', { where: { status: { [Op.ne]: 'disposed' } } }),
    ],
  },
  bed: {
    module: 'bed',
    model: 'Bed',
    noun: 'bed',
    deps: [
      dep('BedAllocation', 'bedId', 'active bed allocations', 'active bed allocation', {
        where: { status: RUN },
      }),
    ],
  },
  facility: {
    module: 'facility',
    model: 'Facility',
    noun: 'facility',
    deps: [
      dep('HostelFacility', 'facilityId', 'hostels using it', 'hostel using it'),
      dep('RoomFacility', 'facilityId', 'rooms using it', 'room using it'),
    ],
  },
  student: {
    module: 'student',
    model: 'Student',
    noun: 'student',
    deps: [
      dep('BedAllocation', 'studentId', 'bed allocations', 'bed allocation', {
        where: { status: RUN },
      }),
      dep('FeeInvoice', 'studentId', 'unpaid invoices', 'unpaid invoice', {
        where: { status: { [Op.in]: ['open', 'partial'] } },
        permanent: true,
      }),
      dep('Fine', 'studentId', 'open fines', 'open fine', {
        where: { status: 'open' },
        permanent: true,
      }),
      dep('MessSubscription', 'studentId', 'mess subscriptions', 'mess subscription', {
        where: { status: { [Op.in]: ['active', 'paused'] } },
      }),
      dep('StudentDocument', 'studentId', 'documents', 'document'),
      dep('StudentGuardian', 'studentId', 'linked guardians', 'linked guardian'),
      dep('Visitor', 'studentId', 'visitor entries', 'visitor entry'),
    ],
  },
  guardian: {
    module: 'guardian',
    model: 'Guardian',
    noun: 'guardian',
    deps: [dep('StudentGuardian', 'guardianId', 'linked students', 'linked student')],
  },
  student_document: {
    module: 'student_document',
    model: 'StudentDocument',
    noun: 'document',
    deps: [],
  },
  fee_category: {
    module: 'fee_category',
    model: 'FeeCategory',
    noun: 'fee category',
    deps: [dep('FeeStructure', 'categoryId', 'fee structures', 'fee structure')],
  },
  fee_structure: {
    module: 'fee_structure',
    model: 'FeeStructure',
    noun: 'fee structure',
    deps: [],
  },
  expense: { module: 'expense', model: 'Expense', noun: 'expense', deps: [] },
  mess_plan: {
    module: 'mess_plan',
    model: 'MessPlan',
    noun: 'mess plan',
    deps: [
      dep('MessSubscription', 'planId', 'student subscriptions', 'student subscription', {
        where: { status: { [Op.in]: ['active', 'paused'] } },
      }),
    ],
  },
  shift: {
    module: 'shift',
    model: 'Shift',
    noun: 'shift',
    deps: [
      dep('StaffMember', 'shiftId', 'staff members', 'staff member', {
        where: { status: { [Op.ne]: 'left' } },
      }),
    ],
  },
  staff: {
    module: 'staff',
    model: 'StaffMember',
    noun: 'staff member',
    instead: 'mark the staff member as "left" instead',
    deps: [
      dep('StaffAttendance', 'staffId', 'attendance records', 'attendance record', {
        permanent: true,
      }),
      dep('SalarySlip', 'staffId', 'salary slips', 'salary slip', { permanent: true }),
      dep('Asset', 'assignedStaffId', 'assigned assets', 'assigned asset', {
        where: { status: { [Op.ne]: 'disposed' } },
      }),
    ],
  },
  vendor: {
    module: 'vendor',
    model: 'Vendor',
    noun: 'vendor',
    instead: 'mark the vendor inactive instead',
    deps: [
      dep('PurchaseOrder', 'vendorId', 'purchase orders', 'purchase order'),
      dep('Asset', 'vendorId', 'assets', 'asset'),
    ],
  },
  purchase_order: {
    module: 'purchase_order',
    model: 'PurchaseOrder',
    noun: 'purchase order',
    deps: [
      dep('StockMovement', 'purchaseOrderId', 'stock movements', 'stock movement', {
        permanent: true,
      }),
    ],
  },
  asset: { module: 'asset', model: 'Asset', noun: 'asset', deps: [] },
  inventory_item: {
    module: 'inventory_item',
    model: 'InventoryItem',
    noun: 'inventory item',
    instead: 'mark the item inactive instead',
    deps: [
      dep('StockMovement', 'itemId', 'stock movements', 'stock movement', { permanent: true }),
      dep('PurchaseOrderLine', 'itemId', 'purchase order lines', 'purchase order line'),
    ],
  },
  complaint: {
    module: 'complaint',
    model: 'Complaint',
    noun: 'complaint',
    deps: [dep('MaintenanceRequest', 'complaintId', 'maintenance requests', 'maintenance request')],
  },
  maintenance_request: {
    module: 'maintenance_request',
    model: 'MaintenanceRequest',
    noun: 'maintenance request',
    deps: [],
  },
  visitor: { module: 'visitor', model: 'Visitor', noun: 'visitor entry', deps: [] },
  role: {
    module: 'role',
    model: 'Role',
    noun: 'role',
    deps: [
      dep('UserRole', 'roleId', 'users assigned to it', 'user assigned to it', {
        where: { revokedAt: null },
      }),
    ],
  },
  permission_group: {
    module: 'permission_group',
    model: 'PermissionGroup',
    noun: 'permission group',
    deps: [
      dep('PermissionModule', 'groupId', 'active modules', 'active module', {
        where: { isActive: true },
      }),
    ],
  },
  permission_module: {
    module: 'permission_module',
    model: 'PermissionModule',
    noun: 'permission module',
    deps: [
      dep('PermissionRight', 'moduleId', 'active rights', 'active right', {
        where: { isActive: true },
      }),
    ],
  },
  permission_right: {
    module: 'permission_right',
    model: 'PermissionRight',
    noun: 'permission right',
    deps: [dep('RolePermission', 'rightId', 'roles granting it', 'role granting it')],
  },
};

const isEntity = (e) => Object.prototype.hasOwnProperty.call(ENTITIES, e);

/** Live rows of `entity` id that still depend on it: [{ label, count, permanent }] (only kinds with count > 0). */
async function findDependents(ctx, entity, id) {
  const def = ENTITIES[entity];
  if (!def) throw notFound('Unknown record type');
  const out = [];
  for (const d of def.deps) {
    const count = await models[d.model].count({
      where: { organizationId: ctx.organizationId, [d.fk]: id, ...d.where },
      transaction: ctx.transaction,
    });
    if (count)
      out.push({ label: count === 1 ? d.singular : d.plural, count, permanent: d.permanent });
  }
  return out;
}
const sentence = (items) => {
  const parts = items.map((i) => `${i.count} ${i.label}`);
  return parts.length <= 1
    ? parts.join('')
    : `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}`;
};
/** The user-facing explanation for a blocked delete. */
function blockedMessage(entity, dependents, displayName) {
  const def = ENTITIES[entity];
  const what = displayName ? `${def.noun} "${displayName}"` : `this ${def.noun}`;
  const movable = dependents.filter((d) => !d.permanent);
  const kept = dependents.filter((d) => d.permanent);
  let msg = `Cannot delete ${what}: it still has ${sentence(dependents)}.`;
  if (movable.length)
    msg += ` Delete ${kept.length ? 'the removable' : 'those'} first, then delete this ${def.noun}.`;
  if (kept.length)
    msg += ` ${movable.length ? 'The rest' : 'Those records'} are kept for audit and cannot be deleted${
      def.instead ? `; ${def.instead}` : ''
    }.`;
  return msg;
}
/** Throws 409 HAS_DEPENDENTS when anything still depends on the record. */
async function assertNoDependents(ctx, entity, id, displayName) {
  const dependents = await findDependents(ctx, entity, id);
  if (dependents.length)
    throw new AppError(
      409,
      'HAS_DEPENDENTS',
      blockedMessage(entity, dependents, displayName),
      dependents,
    );
}

module.exports = { ENTITIES, isEntity, findDependents, assertNoDependents, blockedMessage };
