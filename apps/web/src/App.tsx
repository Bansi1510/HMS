import { lazy, Suspense } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { Provider } from 'react-redux';
import { store } from './store';
import { AuthProvider, useAuth } from './lib/auth';
import { ThemeProvider } from './lib/theme';
import { ToastProvider } from './components/ui/Toast';
import { AppLayout } from './components/layout/AppLayout';
import { Icon } from './components/ui/Icon';
import { Spinner } from './components/ui/Common';
import Login from './pages/auth/Login';
import NewOrganization from './pages/auth/NewOrganization';
import Dashboard from './pages/Dashboard';
const PlatformApp = lazy(() => import('./pages/platform/PlatformApp'));

const Roles = lazy(() => import('./pages/roles/Roles'));
const AssignRights = lazy(() => import('./pages/roles/AssignRights'));
const Catalogue = lazy(() => import('./pages/catalogue/Catalogue'));
const MenuOrder = lazy(() => import('./pages/admin/MenuOrder'));
const Branches = lazy(() => import('./pages/admin/Branches'));
const Users = lazy(() => import('./pages/admin/Users'));
const Settings = lazy(() => import('./pages/admin/Settings'));
const OrgProfile = lazy(() => import('./pages/admin/OrgProfile'));
const Account = lazy(() => import('./pages/admin/Account'));
const Subscription = lazy(() => import('./pages/subscription/Subscription'));
const Infra = (n: string) =>
  lazy(() => import('./pages/infrastructure/Pages').then((m: any) => ({ default: m[n] })));
const Hostels = Infra('Hostels');
const Buildings = Infra('Buildings');
const Floors = Infra('Floors');
const RoomTypes = Infra('RoomTypes');
const Rooms = Infra('Rooms');
const Beds = Infra('Beds');
const Facilities = Infra('Facilities');
const St = (n: string) =>
  lazy(() => import('./pages/students/Students').then((m: any) => ({ default: m[n] })));
const Students = St('Students');
const Guardians = St('Guardians');
const Admissions = St('Admissions');
const StudentDetail = lazy(() => import('./pages/students/StudentDetail'));
const StudentDocuments = lazy(() =>
  import('./pages/students/StudentDetail').then((m) => ({ default: m.StudentDocuments })),
);
const Allocations = lazy(() => import('./pages/allocation/Allocations'));
const Deposits = lazy(() => import('./pages/allocation/Deposits'));
const FeeCategories = lazy(() =>
  import('./pages/finance/Pages').then((m) => ({ default: m.FeeCategories })),
);
const FeeStructures = lazy(() =>
  import('./pages/finance/Pages').then((m) => ({ default: m.FeeStructures })),
);
const Expenses = lazy(() => import('./pages/finance/Pages').then((m) => ({ default: m.Expenses })));
const Fines = lazy(() => import('./pages/finance/Pages').then((m) => ({ default: m.Fines })));
const FeeInvoices = lazy(() => import('./pages/finance/Invoices'));
const FeePayments = lazy(() => import('./pages/finance/Payments'));
const Attendance = lazy(() => import('./pages/attendance/Attendance'));
const Leaves = lazy(() => import('./pages/attendance/Leaves'));
const MessPlans = lazy(() => import('./pages/mess/MessPlans'));
const MessMenu = lazy(() => import('./pages/mess/MessMenu'));
const MessSubscriptions = lazy(() => import('./pages/mess/MessSubscriptions'));
const MessAttendance = lazy(() => import('./pages/mess/MessAttendance'));
const Visitors = lazy(() => import('./pages/visitors/Visitors'));
const Staff = lazy(() => import('./pages/staff/Staff'));
const StaffAttendance = lazy(() => import('./pages/staff/StaffAttendance'));
const Shifts = lazy(() => import('./pages/staff/Shifts'));
const Salary = lazy(() => import('./pages/staff/Salary'));
const Complaints = lazy(() => import('./pages/complaints/Complaints'));
const Maintenance = lazy(() => import('./pages/maintenance/Maintenance'));
const InventoryItems = lazy(() => import('./pages/inventory/Items'));
const Assets = lazy(() => import('./pages/inventory/Assets'));
const Vendors = lazy(() => import('./pages/inventory/Vendors'));
const PurchaseOrders = lazy(() => import('./pages/inventory/PurchaseOrders'));
const HostelDashboard = lazy(() => import('./pages/HostelDashboard'));
const MoneyLedger = lazy(() => import('./pages/finance/Ledger'));
const AuditLogs = lazy(() => import('./pages/admin/AuditLogs'));

/** Route guard. The API is the real gatekeeper; this just avoids rendering screens the user can't use. */
function Guard({ perm, children }: { perm: string; children: JSX.Element }) {
  const { can } = useAuth();
  if (!can(perm)) return <Forbidden />;
  return children;
}
const Forbidden = () => (
  <div className="card mx-auto mt-10 max-w-md p-10 text-center">
    <Icon name="lock" size={36} className="mx-auto mb-3 text-warning" />
    <h4>Access denied</h4>
    <p className="mt-1 text-muted">
      You do not have permission to view this page. Ask an administrator to update your role.
    </p>
  </div>
);
const NotFound = () => (
  <div className="card mx-auto mt-10 max-w-md p-10 text-center">
    <h4>Page not found</h4>
  </div>
);
const Splash = () => (
  <div className="grid min-h-screen place-items-center">
    <Spinner size={84} />
  </div>
);

function Routing() {
  const { status } = useAuth();
  if (status === 'loading') return <Splash />;
  if (status === 'anonymous')
    return (
      <Routes>
        <Route path="*" element={<Login />} />
      </Routes>
    );
  if (status === 'no-org')
    return (
      <Routes>
        <Route path="*" element={<NewOrganization standalone />} />
      </Routes>
    );
  return (
    <Suspense fallback={<Splash />}>
      <Routes>
        <Route element={<AppLayout />}>
          <Route index element={<Dashboard />} />
          <Route path="dashboard" element={<Dashboard />} />
          <Route path="dashboard" element={<Navigate to="/" replace />} />
          <Route path="login" element={<Navigate to="/" replace />} />
          <Route path="organizations/new" element={<NewOrganization />} />
          <Route path="account" element={<Account />} />
          <Route
            path="admin/roles"
            element={
              <Guard perm="role.view">
                <Roles />
              </Guard>
            }
          />
          <Route
            path="admin/roles/:id/rights"
            element={
              <Guard perm="role.assign_permission">
                <AssignRights />
              </Guard>
            }
          />
          <Route
            path="admin/permission-groups"
            element={
              <Guard perm="permission_group.view">
                <Catalogue key="g" initial="group" />
              </Guard>
            }
          />
          <Route
            path="admin/permission-modules"
            element={
              <Guard perm="permission_module.view">
                <Catalogue key="m" initial="module" />
              </Guard>
            }
          />
          <Route
            path="admin/permission-rights"
            element={
              <Guard perm="permission_right.view">
                <Catalogue key="r" initial="right" />
              </Guard>
            }
          />
          <Route
            path="admin/user-roles"
            element={
              <Guard perm="user_role.view">
                <Users />
              </Guard>
            }
          />
          <Route
            path="admin/users"
            element={
              <Guard perm="org_user.view">
                <Users />
              </Guard>
            }
          />
          <Route
            path="admin/branches"
            element={
              <Guard perm="branch.view">
                <Branches />
              </Guard>
            }
          />
          <Route
            path="admin/organization"
            element={
              <Guard perm="organization.view">
                <OrgProfile />
              </Guard>
            }
          />
          <Route
            path="admin/settings"
            element={
              <Guard perm="org_setting.view">
                <Settings />
              </Guard>
            }
          />
          <Route
            path="admin/menu-order"
            element={
              <Guard perm="menu_order.view">
                <MenuOrder />
              </Guard>
            }
          />
          <Route
            path="subscription"
            element={
              <Guard perm="subscription.view">
                <Subscription />
              </Guard>
            }
          />
          <Route
            path="subscription/invoices"
            element={
              <Guard perm="subscription_invoice.view">
                <Subscription />
              </Guard>
            }
          />
          <Route
            path="subscription/payments"
            element={
              <Guard perm="subscription_payment.view">
                <Subscription />
              </Guard>
            }
          />
          <Route
            path="hostels"
            element={
              <Guard perm="hostel.view">
                <Hostels />
              </Guard>
            }
          />
          <Route
            path="buildings"
            element={
              <Guard perm="building.view">
                <Buildings />
              </Guard>
            }
          />
          <Route
            path="floors"
            element={
              <Guard perm="floor.view">
                <Floors />
              </Guard>
            }
          />
          <Route
            path="room-types"
            element={
              <Guard perm="room_type.view">
                <RoomTypes />
              </Guard>
            }
          />
          <Route
            path="rooms"
            element={
              <Guard perm="room.view">
                <Rooms />
              </Guard>
            }
          />
          <Route
            path="beds"
            element={
              <Guard perm="bed.view">
                <Beds />
              </Guard>
            }
          />
          <Route
            path="facilities"
            element={
              <Guard perm="facility.view">
                <Facilities />
              </Guard>
            }
          />
          <Route
            path="students"
            element={
              <Guard perm="student.view">
                <Students />
              </Guard>
            }
          />
          <Route
            path="students/:id"
            element={
              <Guard perm="student.view">
                <StudentDetail />
              </Guard>
            }
          />
          <Route
            path="guardians"
            element={
              <Guard perm="guardian.view">
                <Guardians />
              </Guard>
            }
          />
          <Route
            path="admissions"
            element={
              <Guard perm="student_admission.view">
                <Admissions />
              </Guard>
            }
          />
          <Route
            path="student-documents"
            element={
              <Guard perm="student_document.view">
                <StudentDocuments />
              </Guard>
            }
          />
          <Route
            path="allocations"
            element={
              <Guard perm="allocation.view">
                <Allocations />
              </Guard>
            }
          />
          <Route
            path="deposits"
            element={
              <Guard perm="deposit.view">
                <Deposits />
              </Guard>
            }
          />
          <Route
            path="fees/categories"
            element={
              <Guard perm="fee_category.view">
                <FeeCategories />
              </Guard>
            }
          />
          <Route
            path="fees/structures"
            element={
              <Guard perm="fee_structure.view">
                <FeeStructures />
              </Guard>
            }
          />
          <Route
            path="fees/invoices"
            element={
              <Guard perm="fee_invoice.view">
                <FeeInvoices />
              </Guard>
            }
          />
          <Route
            path="fees/payments"
            element={
              <Guard perm="fee_payment.view">
                <FeePayments />
              </Guard>
            }
          />
          <Route
            path="fees/fines"
            element={
              <Guard perm="fine.view">
                <Fines />
              </Guard>
            }
          />
          <Route
            path="expenses"
            element={
              <Guard perm="expense.view">
                <Expenses />
              </Guard>
            }
          />
          <Route
            path="attendance"
            element={
              <Guard perm="attendance.view">
                <Attendance />
              </Guard>
            }
          />
          <Route
            path="leaves"
            element={
              <Guard perm="leave.view">
                <Leaves />
              </Guard>
            }
          />
          <Route
            path="mess/plans"
            element={
              <Guard perm="mess_plan.view">
                <MessPlans />
              </Guard>
            }
          />
          <Route
            path="mess/menus"
            element={
              <Guard perm="mess_menu.view">
                <MessMenu />
              </Guard>
            }
          />
          <Route
            path="mess/subscriptions"
            element={
              <Guard perm="mess_subscription.view">
                <MessSubscriptions />
              </Guard>
            }
          />
          <Route
            path="mess/attendance"
            element={
              <Guard perm="mess_attendance.view">
                <MessAttendance />
              </Guard>
            }
          />
          <Route
            path="staff"
            element={
              <Guard perm="staff.view">
                <Staff />
              </Guard>
            }
          />
          <Route
            path="staff/attendance"
            element={
              <Guard perm="staff_attendance.view">
                <StaffAttendance />
              </Guard>
            }
          />
          <Route
            path="staff/shifts"
            element={
              <Guard perm="shift.view">
                <Shifts />
              </Guard>
            }
          />
          <Route
            path="staff/salary"
            element={
              <Guard perm="salary.view">
                <Salary />
              </Guard>
            }
          />
          <Route
            path="complaints"
            element={
              <Guard perm="complaint.view">
                <Complaints />
              </Guard>
            }
          />
          <Route
            path="maintenance"
            element={
              <Guard perm="maintenance_request.view">
                <Maintenance />
              </Guard>
            }
          />
          <Route
            path="inventory"
            element={
              <Guard perm="inventory_item.view">
                <InventoryItems />
              </Guard>
            }
          />
          <Route
            path="assets"
            element={
              <Guard perm="asset.view">
                <Assets />
              </Guard>
            }
          />
          <Route
            path="vendors"
            element={
              <Guard perm="vendor.view">
                <Vendors />
              </Guard>
            }
          />
          <Route
            path="purchase-orders"
            element={
              <Guard perm="purchase_order.view">
                <PurchaseOrders />
              </Guard>
            }
          />
          <Route
            path="visitors"
            element={
              <Guard perm="visitor.view">
                <Visitors />
              </Guard>
            }
          />
          <Route path="hostel-dashboard/:id" element={<HostelDashboard />} />
          <Route
            path="finance/ledger"
            element={
              <Guard perm="ledger.view">
                <MoneyLedger />
              </Guard>
            }
          />
          <Route
            path="admin/audit-logs"
            element={
              <Guard perm="audit_log.view">
                <AuditLogs />
              </Guard>
            }
          />
          <Route path="*" element={<NotFound />} />
        </Route>
      </Routes>
    </Suspense>
  );
}
/** Two separate realms: /platform/* (Super Admin, own session) vs everything else (tenant app, AuthProvider). */
function Realm() {
  const { pathname } = useLocation();
  if (pathname === '/platform' || pathname.startsWith('/platform/'))
    return (
      <Suspense fallback={<Splash />}>
        <PlatformApp />
      </Suspense>
    );
  return (
    <AuthProvider>
      <Routing />
    </AuthProvider>
  );
}
export default function App() {
  return (
    <Provider store={store}>
      <ThemeProvider>
        <ToastProvider>
          <BrowserRouter>
            <Realm />
          </BrowserRouter>
        </ToastProvider>
      </ThemeProvider>
    </Provider>
  );
}
