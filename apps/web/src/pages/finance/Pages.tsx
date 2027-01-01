import { useCallback, useEffect, useState } from 'react';
import Select from '../../components/ui/Select';
import { usePageSize } from '../../hooks/usePageSize';
import { Grid } from '../../components/ui/Grid';
import { useAppDispatch, useAppSelector } from '../../store/hooks';
import { createFine, fetchFines } from '../../slices/fine/thunk';
import { selectFines } from '../../slices/fine/reducer';
import { approveExpense } from '../../slices/expense/thunk';
import { useAuth } from '../../lib/auth';
import { useToast } from '../../components/ui/Toast';
import { Modal } from '../../components/ui/Modal';
import {
  Badge,
  Empty,
  ErrorState,
  Field,
  PageHeader,
  Skeleton,
  Spinner,
  errMsg,
} from '../../components/ui/Common';
import Resource, { statusTone, useOptions } from '../infrastructure/Resource';
import { NoteAction, StudentPicker, day, inr, tone } from './shared';

const clean = (o: Record<string, any>) =>
  Object.fromEntries(
    Object.entries(o).filter(([, x]) => x !== '' && x !== undefined && x !== null),
  );
const ACTIVE = {
  type: 'select' as const,
  options: [
    { value: 'active', label: 'Active' },
    { value: 'inactive', label: 'Inactive' },
  ],
};
const TRAIL = ['Finance'];

export function FeeCategories() {
  return (
    <Resource
      title="Fee Categories"
      trail={TRAIL}
      perm="fee_category"
      path="/fees/categories"
      singular="Category"
      blank={{ name: '', kind: 'recurring', status: 'active' }}
      columns={[
        { label: 'Name', render: (r) => <b className="text-heading">{r.name}</b> },
        {
          label: 'Type',
          render: (r) => <span className="capitalize">{r.kind.replace('_', ' ')}</span>,
        },
        { label: 'Status', render: (r) => <Badge tone={statusTone(r.status)}>{r.status}</Badge> },
      ]}
      fields={[
        { key: 'name', label: 'Name', required: true },
        {
          key: 'kind',
          label: 'Type',
          type: 'select',
          options: [
            { value: 'recurring', label: 'Recurring' },
            { value: 'one_time', label: 'One time' },
          ],
        },
        { key: 'status', label: 'Status', ...ACTIVE },
      ]}
      toForm={(r) => ({ name: r.name, kind: r.kind, status: r.status })}
      toBody={(f) => ({ name: f.name, kind: f.kind, status: f.status })}
    />
  );
}

export function FeeStructures() {
  return (
    <Resource
      title="Fee Structures"
      trail={TRAIL}
      perm="fee_structure"
      path="/fees/structures"
      singular="Structure"
      searchable={false}
      blank={{
        categoryId: '',
        hostelId: '',
        roomTypeId: '',
        amount: '',
        frequency: 'monthly',
        status: 'active',
      }}
      columns={[
        { label: 'Category', render: (r) => <b className="text-heading">{r.category_name}</b> },
        { label: 'Hostel', render: (r) => r.hostel_name || 'All hostels' },
        { label: 'Room type', render: (r) => r.room_type_name || 'All room types' },
        { label: 'Amount', right: true, render: (r) => inr(r.amount) },
        {
          label: 'Frequency',
          render: (r) => <span className="capitalize">{r.frequency.replace('_', ' ')}</span>,
        },
        { label: 'Status', render: (r) => <Badge tone={statusTone(r.status)}>{r.status}</Badge> },
      ]}
      fields={[
        {
          key: 'categoryId',
          label: 'Category',
          required: true,
          remote: { path: '/fees/categories', label: (r: any) => r.name },
        },
        {
          key: 'hostelId',
          label: 'Hostel',
          hint: 'Leave empty to apply to every hostel',
          remote: { path: '/hostels', label: (r: any) => r.name },
        },
        {
          key: 'roomTypeId',
          label: 'Room type',
          hint: 'Leave empty to apply to every room type',
          remote: { path: '/room-types', label: (r: any) => r.name },
        },
        {
          key: 'amount',
          label: 'Amount (₹)',
          type: 'number',
          required: true,
          min: 0,
          step: '0.01',
        },
        {
          key: 'frequency',
          label: 'Frequency',
          type: 'select',
          options: [
            { value: 'monthly', label: 'Monthly (added to every rent invoice)' },
            { value: 'one_time', label: 'One time' },
          ],
        },
        { key: 'status', label: 'Status', ...ACTIVE },
      ]}
      toForm={(r) => ({
        categoryId: r.category_id,
        hostelId: r.hostel_id ?? '',
        roomTypeId: r.room_type_id ?? '',
        amount: r.amount,
        frequency: r.frequency,
        status: r.status,
      })}
      toBody={(f) => ({
        categoryId: f.categoryId,
        hostelId: f.hostelId || null,
        roomTypeId: f.roomTypeId || null,
        amount: Number(f.amount),
        frequency: f.frequency,
        status: f.status,
      })}
    />
  );
}

export function Expenses() {
  const { can } = useAuth();
  const { toast } = useToast();
  const dispatch = useAppDispatch();
  return (
    <Resource
      title="Expenses"
      trail={TRAIL}
      perm="expense"
      path="/expenses"
      singular="Expense"
      blank={{
        hostelId: '',
        category: '',
        title: '',
        vendor: '',
        amount: '',
        expenseDate: new Date().toISOString().slice(0, 10),
      }}
      filters={[
        {
          key: 'status',
          label: 'Status',
          options: [
            { value: 'pending', label: 'Pending' },
            { value: 'approved', label: 'Approved' },
            { value: 'rejected', label: 'Rejected' },
          ],
        },
        {
          key: 'hostelId',
          label: 'Hostel',
          remote: { path: '/hostels', label: (r: any) => r.name },
        },
      ]}
      columns={[
        { label: 'Date', render: (r) => day(r.expense_date) },
        { label: 'Title', render: (r) => <b className="text-heading">{r.title}</b> },
        { label: 'Category', render: (r) => r.category },
        { label: 'Vendor', render: (r) => r.vendor || '—' },
        { label: 'Hostel', render: (r) => r.hostel_name || 'Organization' },
        { label: 'Amount', right: true, render: (r) => inr(r.amount) },
        { label: 'Status', render: (r) => <Badge tone={tone(r.status)}>{r.status}</Badge> },
      ]}
      fields={[
        { key: 'title', label: 'Title', required: true },
        {
          key: 'category',
          label: 'Category',
          required: true,
          hint: 'e.g. Repairs, Electricity, Salaries',
        },
        { key: 'vendor', label: 'Vendor' },
        {
          key: 'amount',
          label: 'Amount (₹)',
          type: 'number',
          required: true,
          min: 0,
          step: '0.01',
        },
        { key: 'expenseDate', label: 'Date', type: 'date', required: true },
        {
          key: 'hostelId',
          label: 'Hostel',
          hint: 'Leave empty for an organization-level expense',
          remote: { path: '/hostels', label: (r: any) => r.name },
        },
      ]}
      toForm={(r) => ({
        hostelId: r.hostel_id ?? '',
        category: r.category,
        title: r.title,
        vendor: r.vendor ?? '',
        amount: r.amount,
        expenseDate: r.expense_date,
      })}
      toBody={(f) =>
        clean({
          hostelId: f.hostelId || null,
          category: f.category,
          title: f.title,
          vendor: f.vendor || null,
          amount: Number(f.amount),
          expenseDate: f.expenseDate,
        })
      }
      rowActions={(r, refresh) =>
        r.status === 'pending' ? (
          <>
            {can('expense.approve') && (
              <button
                className="btn-light btn-sm text-success"
                onClick={() =>
                  dispatch(approveExpense(r.id))
                    .unwrap()
                    .then(() => {
                      toast('success', 'Approved');
                      refresh();
                    })
                    .catch((e) => toast('error', errMsg(e)))
                }
              >
                Approve
              </button>
            )}
            {can('expense.reject') && (
              <NoteAction
                label="Reject"
                danger
                title="Reject expense"
                path={`/expenses/${r.id}/reject`}
                field="note"
                onDone={refresh}
              />
            )}
          </>
        ) : null
      }
    />
  );
}

export function Fines() {
  const { can } = useAuth();
  const { toast } = useToast();
  const dispatch = useAppDispatch();
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = usePageSize();
  const [status, setStatus] = useState('');
  const [search, setSearch] = useState('');
  const [adding, setAdding] = useState(false);
  const [student, setStudent] = useState<any>(null);
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const list = useAppSelector(selectFines);
  const load = useCallback(
    () => void dispatch(fetchFines({ page, limit: pageSize, status, q: search })),
    [dispatch, pageSize, page, status, search],
  );
  useEffect(load, [load]);
  const refresh = load;
  const [saving, setSaving] = useState(false);
  const add = () => {
    setSaving(true);
    dispatch(createFine({ studentId: student.id, amount: Number(amount), reason }))
      .unwrap()
      .then(() => {
        toast('success', 'Fine recorded — it is billed on the student’s next invoice');
        setAdding(false);
        setStudent(null);
        setAmount('');
        setReason('');
        refresh();
      })
      .catch((e) => toast('error', errMsg(e)))
      .finally(() => setSaving(false));
  };
  return (
    <>
      <PageHeader
        title="Fines"
        trail={TRAIL}
        actions={
          can('fine.add') ? (
            <button className="btn-primary" onClick={() => setAdding(true)}>
              Add fine
            </button>
          ) : undefined
        }
      />
      <div className="card">
        <div className="flex flex-wrap gap-2 border-b border-line p-3">
          <input
            className="input max-w-xs"
            placeholder="Search…"
            aria-label="Search"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
          />
          <Select
            className="input max-w-[11rem]"
            aria-label="Status"
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All statuses</option>
            <option value="open">Open</option>
            <option value="invoiced">Invoiced</option>
            <option value="waived">Waived</option>
          </Select>
        </div>
        {list.status === 'loading' && !list.data.rows.length ? (
          <Skeleton />
        ) : list.status === 'error' ? (
          <ErrorState error={list.error} retry={load} />
        ) : !list.data.rows.length ? (
          <Empty title="No fines found" />
        ) : (
          <>
            <Grid
              label="Fines"
              rows={list.data.rows}
              columns={[
                { key: 'created_at', title: 'Date', render: (r: any) => day(r.created_at) },
                {
                  key: 'student',
                  title: 'Student',
                  render: (r: any) => (
                    <span>
                      <b>{r.student_name}</b> <span className="text-muted">{r.admission_no}</span>
                    </span>
                  ),
                },
                { key: 'hostel', title: 'Hostel', render: (r: any) => r.hostel_name || '—' },
                { key: 'reason', title: 'Reason', render: (r: any) => r.reason },
                {
                  key: 'amount',
                  title: 'Amount',
                  align: 'right',
                  render: (r: any) => inr(r.amount),
                },
                {
                  key: 'status',
                  title: 'Status',
                  render: (r: any) => <Badge tone={tone(r.status)}>{r.status}</Badge>,
                },
                {
                  key: '_a',
                  title: 'Actions',
                  align: 'right',
                  fixed: 'right',
                  sortable: false,
                  render: (r: any) =>
                    r.status === 'open' && can('fine.waive_fine') ? (
                      <NoteAction
                        label="Waive"
                        title="Waive fine"
                        path={`/fees/fines/${r.id}/waive`}
                        onDone={refresh}
                      />
                    ) : null,
                },
              ]}
              paging={{
                onLimit: setPageSize,
                page: list.data.meta!.page,
                limit: list.data.meta!.limit,
                total: list.data.meta!.total,
                onPage: setPage,
              }}
            />
          </>
        )}
      </div>
      {adding && (
        <Modal
          open
          onClose={() => setAdding(false)}
          title="Add fine"
          footer={
            <>
              <button className="btn-light" onClick={() => setAdding(false)}>
                Close
              </button>
              <button
                className="btn-primary"
                disabled={saving || !student || !(Number(amount) > 0) || reason.trim().length < 5}
                onClick={add}
              >
                {saving ? <Spinner /> : 'Add fine'}
              </button>
            </>
          }
        >
          <Field label="Student" required>
            <StudentPicker value={student} onChange={setStudent} />
          </Field>
          <Field label="Amount (₹)" required>
            <input
              className="input"
              type="number"
              min={0}
              step="0.01"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
            />
          </Field>
          <Field label="Reason" required>
            <input
              className="input"
              maxLength={300}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </Field>
        </Modal>
      )}
    </>
  );
}
