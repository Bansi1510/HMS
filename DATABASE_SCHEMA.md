# Database Schema — ERD Plan

## Conventions
- PK `id UUID DEFAULT gen_random_uuid()`; all timestamps `TIMESTAMPTZ`; money `NUMERIC(14,2)`; rates/qty `NUMERIC(14,3)`.
- Every tenant table: `organization_id UUID NOT NULL`, `UNIQUE (organization_id, id)`, children use composite FK `(organization_id, x_id) → x(organization_id, id)`.
- Standard columns: `created_at, updated_at, created_by, updated_by`; `deleted_at` (soft delete) on master data only. Financial/ledger/audit tables: no soft delete, append-only.
- Unique business keys are scoped by org (e.g. `UNIQUE (organization_id, hostel_id, room_no)`), partial where soft delete applies (`WHERE deleted_at IS NULL`).
- Enumerations: Postgres CHECK constraints on text columns (easier to migrate than ENUM types).
- Indexes lead with `organization_id`. RLS on all tenant tables.

## Entity groups (tenant = T, global = G, platform = P)

### Identity & access
G `users`(mobile unique, name, email, status, authz fields) · G `otp_requests`(mobile_hash, purpose, otp_hmac, attempts, expires_at, ip) · G `user_sessions`(user_id, org_id, refresh_hash, family_id, device_id, ip, ua, revoked_at, expires_at) · G `user_devices`(push token, platform) · G `login_history` · P `platform_admins` + `platform_admin_sessions`
T `organization_members`(org, user, type [owner|staff|student|guardian], status, joined_at)
RBAC (see RBAC_DESIGN): `permission_groups, permission_modules, permission_rights, roles, role_permissions, user_roles, rbac_audit_logs`

### SaaS platform
`organizations`(name, slug, status, timezone, currency, owner_user_id, settings JSONB) · `organization_settings`(key/value typed) · `branches`(T) · `plans` · `plan_features`(plan, feature_key, bool/limit) · `organization_subscriptions`(org, plan, status, period start/end, trial_end, grace_end, cancel_at_period_end, billing_cycle) · `subscription_history` · `subscription_invoices`(number, amount, tax, status) · `subscription_payments` · `manual_payment_requests`(reference, proof_file_id, status, reviewed_by) · `payment_transactions`(gateway, order_id, payment_id, status, raw JSONB) · `platform_announcements` · `platform_audit_logs` · `webhook_events`(provider, event_id UNIQUE, payload, status, processed_at)

### Infrastructure
T `hostels`(branch_id, name, type boys|girls|coed, address, status) · `buildings` · `floors` · `room_types`(capacity, base rent) · `rooms`(floor, type, room_no, capacity, status) · `beds`(room, bed_no, status) · `facilities` · `hostel_facilities` (M:N) · `room_facilities`

### Students
T `students`(membership/user_id?, admission_no, gender, dob, status, photo_file_id, …) · `student_admissions`(application → approved → admitted workflow) · `guardians` · `student_guardians`(relation, is_primary, is_emergency) · `student_education` · `emergency_contacts` · `student_documents`(type, file_id, verification_status, verified_by) · `student_status_history`

### Allocation
T `bed_allocations`(student, bed, start/end, status, check_in_at, check_out_at; exclusion constraint) · `room_transfers`(from/to allocation, reason, approved_by) · `security_deposits`(student, amount, status) · `deposit_refunds` · `vacate_requests`

### Finance
T `fee_categories` · `fee_structures`(hostel, academic_year, cycle) · `fee_structure_items` · `student_fee_assignments` · `fee_invoices`(number, student, due_date, total, status) · `invoice_items` · `fee_payments`(receipt_no, amount, mode, ref, status, received_by) · `payment_allocations`(payment, invoice, amount) · `refunds` · `fines`(+ `fine_waivers`) · `expenses`(+ `expense_categories`) · `financial_transactions`(append-only ledger) · `receipts`(file_id) · `number_sequences`(org, scope, fy, next_value)

### Attendance & leave
T `attendance_sessions`(hostel, date, type) · `student_attendance`(session, student, status, marked_by; unique session+student) · `leave_applications` · `leave_approvals` · `leave_movements`(departed_at, returned_at)

### Mess
T `mess_plans` · `meal_items` · `mess_menus`(date/weekday, meal type) · `mess_menu_items` · `mess_subscriptions` · `mess_attendance` · `mess_expenses` · `mess_feedback`

### Security / visitors
T `visitors` · `visit_requests`(student, status) · `visit_approvals` · `visitor_entries`(in/out) · `security_incidents`

### Staff
T `staff`(membership, designation) · `staff_hostel_assignments` · `shifts` · `staff_shift_assignments` · `staff_attendance` · `salary_structures` · `salary_payments`

### Maintenance
T `complaint_categories` · `complaints` · `complaint_comments` · `complaint_attachments`(file_id) · `maintenance_requests` · `maintenance_assignments` · `maintenance_history`

### Inventory
T `inventory_categories` · `inventory_items` · `stock_levels`(item, hostel, qty) · `inventory_transactions`(append-only) · `assets` · `asset_maintenance` · `vendors` · `purchase_orders` · `purchase_order_items`

### Communication
T `notification_templates` · `notifications` · `notification_deliveries`(channel, status, provider_ref) · `announcements` · `announcement_audiences`

### System
T `file_assets`(public_id, secure_url?, resource_type, format, bytes, original_name, category, access_level, uploaded_by) · `audit_logs`(actor, action, entity, entity_id, diff JSONB, ip, request_id) · `background_jobs`(tracking) · `system_configurations`

## Key relationships (summary)
organizations 1─* branches 1─* hostels 1─* buildings 1─* floors 1─* rooms 1─* beds
students 1─* bed_allocations *─1 beds · students *─* guardians · students 1─* fee_invoices 1─* invoice_items
fee_payments *─* fee_invoices via payment_allocations
users *─* organizations via organization_members · members *─* roles via user_roles(hostel scope) · roles *─* rights via role_permissions · rights *─1 modules *─1 groups

## Gaps found in the spec (entities added)
`organization_members`, `user_sessions/devices/login_history/otp_requests`, `platform_admins`, `student_admissions`, `student_status_history`, `vacate_requests`, `deposit_refunds`, `fine_waivers`, `receipts`, `credit notes` (via negative-invoice/reversal rows), `visit_requests`, `notification_deliveries`, `announcement_audiences`, `stock_levels`, `purchase_order_items`, `system_configurations`, `rbac_audit_logs`, `device tokens`.

## Special constraints
- Allocation overlap: GiST exclusion (see ARCHITECTURE §8); one active allocation per student (partial unique).
- `payment_allocations`: `amount > 0`; service-enforced sums under row locks; ledger and payments immutable via triggers.
- Last-owner protection and plan-limit checks in transactions.
- `organization_members` unique `(organization_id, user_id)`; one active subscription per org (partial unique).
- Soft-deleted rows excluded from unique keys via partial indexes.

## Scale notes
~150 tables. Partition candidates later: `student_attendance`, `financial_transactions`, `audit_logs`, `notification_deliveries` by month. Keep JSONB only for gateway payloads, settings and audit diffs.

## Phase 7 tables (billing)
`plans` (G), `plan_features` (G; `kind` flag|limit, NULL int = unlimited), `organization_subscriptions` (T; one live row per org), `subscription_history` (T, immutable), `subscription_invoices` (T; guard trigger: only issued→paid/void, never deleted), `subscription_payments` (T), `manual_payment_requests` (T; unique `lower(reference)` unless rejected), `payment_transactions` (T, immutable ledger), `webhook_events` (P), `number_sequences` (P; `next_sequence()` for gap-free invoice numbers `HMS/<FY>/000001`), `file_assets` (T; Cloudinary public_id, authenticated delivery).

## Phase 8 tables (infrastructure)
`facilities`, `room_types` (org masters) · `hostels(branch_id→branches)` · `buildings(hostel)` · `floors(building, hostel; unique floor_no per building)` · `rooms(hostel, building, floor, room_type; unique room_no per hostel; capacity)` · `beds(hostel, room; status available|occupied|reserved|maintenance)` · `hostel_facilities`, `room_facilities` (M:N). All carry `organization_id` with composite FKs to their parents, RLS, `deleted_at`. Triggers: `beds_capacity_guard`, `beds_in_use_guard`.

## Phase 9 tables (students)
`students(admission_no unique per org, hostel_id nullable, status active|inactive|blocked|alumni, admission_id)` · `student_status_history` (append-only) · `guardians` · `student_guardians(relation, is_primary [one per student], is_emergency)` · `student_admissions(application_no, status, decided_*, student_id)` · `student_documents(doc_type, file_id→file_assets, status pending|verified|rejected, verified_by)`. Education details live on the student row (institution, course, year); emergency contacts are guardians flagged `is_emergency`.

## Phase 10 tables (allocation)
`bed_allocations` (composite FKs; unique partial indexes on live bed / live student; `alloc_consistency` trigger), `room_transfers` (immutable), `security_deposits` (one account per student), `deposit_transactions` (append-only ledger; UPDATE/DELETE revoked from `hms_app`; balance never stored). All RLS-protected.
