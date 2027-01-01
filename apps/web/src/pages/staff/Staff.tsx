import { useCallback, useEffect, useState } from 'react';
import { DeleteDialog } from '../../components/ui/DeleteDialog';
import Select from '../../components/ui/Select';
import { usePageSize } from '../../hooks/usePageSize';
import { Grid } from '../../components/ui/Grid';
import { useAppDispatch, useAppSelector } from '../../store/hooks';
import { createStaff, deleteStaff, fetchStaff, updateStaff } from '../../slices/staff/thunk';
import { selectStaff } from '../../slices/staff/reducer';
import { fetchShiftOptions } from '../../slices/shift/thunk';
import { selectShiftOptions } from '../../slices/shift/reducer';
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
import { inr } from '../finance/shared';
import { Bar, DESIGNATIONS, STAFF_STATUS, label, statusTone, today, useHostelPick } from './shared';

const blank = {
  hostelId: '',
  employeeCode: '',
  fullName: '',
  designation: 'other',
  mobile: '',
  email: '',
  joiningDate: today(),
  baseSalary: '',
  shiftId: '',
  notes: '',
  status: 'active',
};

export default function Staff() {
  const { can } = useAuth();
  const { toast } = useToast();
  const dispatch = useAppDispatch();
  const { hostelId, select, hostels } = useHostelPick(true);
  const [status, setStatus] = useState('');
  const [designation, setDesignation] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = usePageSize();
  const [edit, setEdit] = useState<any>(null);
  const [del, setDel] = useState<any>(null);
  const [saving, setSaving] = useState(false);
  const q = useAppSelector(selectStaff);
  const shifts = useAppSelector(selectShiftOptions);
  useEffect(() => setPage(1), [hostelId, status, designation, search]);
  const refresh = useCallback(
    () =>
      void dispatch(
        fetchStaff({ hostelId, status, designation, q: search, page, limit: pageSize }),
      ),
    [dispatch, hostelId, status, designation, search, page, pageSize],
  );
  useEffect(refresh, [refresh]);
  const formHostel = edit?.hostelId;
  useEffect(() => {
    if (formHostel) void dispatch(fetchShiftOptions({ hostelId: formHostel, limit: 100 }));
  }, [dispatch, formHostel]);
  const set = (k: string, v: any) => setEdit((s: any) => ({ ...s, [k]: v }));
  const save = (f: any) => {
    const body: Record<string, unknown> = {
      fullName: f.fullName.trim(),
      designation: f.designation,
      mobile: f.mobile.trim() || null,
      email: f.email.trim() || null,
      joiningDate: f.joiningDate,
      baseSalary: f.baseSalary,
      shiftId: f.shiftId || null,
      notes: f.notes.trim() || null,
    };
    setSaving(true);
    dispatch(
      f.id
        ? updateStaff({ id: f.id, body: { ...body, status: f.status } })
        : createStaff({
            ...body,
            hostelId: f.hostelId,
            ...(f.employeeCode.trim() ? { employeeCode: f.employeeCode.trim() } : {}),
          }),
    )
      .unwrap()
      .then(() => {
        toast('success', 'Staff member saved');
        setEdit(null);
        refresh();
      })
      .catch((e) => toast('error', errMsg(e)))
      .finally(() => setSaving(false));
  };
  return (
    <>
      <PageHeader
        title="Staff"
        trail={['Staff']}
        actions={
          can('staff.add') ? (
            <button
              className="btn-primary"
              onClick={() =>
                setEdit({ ...blank, hostelId: hostelId || hostels.opts[0]?.value || '' })
              }
            >
              Add staff
            </button>
          ) : undefined
        }
      />
      <div className="card">
        <Bar>
          {select}
          <Select
            className="input max-w-[11rem]"
            aria-label="Status"
            value={status}
            onChange={(e) => setStatus(e.target.value)}
          >
            <option value="">All statuses</option>
            {STAFF_STATUS.map((s) => (
              <option key={s} value={s}>
                {label(s)}
              </option>
            ))}
          </Select>
          <Select
            className="input max-w-[11rem]"
            aria-label="Designation"
            value={designation}
            onChange={(e) => setDesignation(e.target.value)}
          >
            <option value="">All roles</option>
            {DESIGNATIONS.map((s) => (
              <option key={s} value={s}>
                {label(s)}
              </option>
            ))}
          </Select>
          <input
            className="input max-w-[16rem]"
            placeholder="Search name, code or mobile…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </Bar>
        {q.status === 'idle' || (q.status === 'loading' && !q.data.rows.length) ? (
          <Skeleton />
        ) : q.status === 'error' ? (
          <ErrorState error={q.error} retry={refresh} />
        ) : !q.data.rows.length ? (
          <Empty title="No staff found" />
        ) : (
          <Grid
            label="Staff"
            rows={q.data.rows}
            columns={[
              {
                key: '_a',
                title: 'Actions',
                sortable: false,
                render: (r: any) => (
                  <div className="flex gap-1">
                    {can('staff.edit') && (
                      <button
                        className="btn-light btn-sm"
                        onClick={() =>
                          setEdit({
                            id: r.id,
                            hostelId: r.hostel_id,
                            employeeCode: r.employee_code,
                            fullName: r.full_name,
                            designation: r.designation,
                            mobile: r.mobile || '',
                            email: r.email || '',
                            joiningDate: r.joining_date,
                            baseSalary: r.base_salary,
                            shiftId: r.shift_id || '',
                            notes: r.notes || '',
                            status: r.status,
                          })
                        }
                      >
                        Edit
                      </button>
                    )}
                    {can('staff.delete') && (
                      <button className="btn-light btn-sm text-danger" onClick={() => setDel(r)}>
                        Delete
                      </button>
                    )}
                  </div>
                ),
              },
              { key: 'employee_code', title: 'Code', render: (r: any) => r.employee_code },
              { key: 'full_name', title: 'Name', render: (r: any) => <b>{r.full_name}</b> },
              { key: 'designation', title: 'Role', render: (r: any) => label(r.designation) },
              { key: 'hostel_name', title: 'Hostel', render: (r: any) => r.hostel_name },
              { key: 'shift_name', title: 'Shift', render: (r: any) => r.shift_name || '—' },
              { key: 'mobile', title: 'Mobile', render: (r: any) => r.mobile || '—' },
              { key: 'joining_date', title: 'Joined', render: (r: any) => r.joining_date },
              {
                key: 'base_salary',
                title: 'Base salary',
                align: 'right',
                render: (r: any) => inr(r.base_salary),
              },
              {
                key: 'status',
                title: 'Status',
                render: (r: any) => <Badge tone={statusTone(r.status)}>{r.status}</Badge>,
              },
            ]}
            paging={{
              onLimit: setPageSize,
              page: q.data.meta!.page,
              limit: q.data.meta!.limit,
              total: q.data.meta!.total,
              onPage: setPage,
            }}
          />
        )}
      </div>
      {edit && (
        <Modal
          open
          onClose={() => setEdit(null)}
          title={edit.id ? 'Edit staff member' : 'New staff member'}
          footer={
            <>
              <button className="btn-light" onClick={() => setEdit(null)}>
                Close
              </button>
              <button
                className="btn-primary"
                disabled={
                  saving ||
                  edit.fullName.trim().length < 2 ||
                  edit.baseSalary === '' ||
                  !edit.hostelId ||
                  !edit.joiningDate
                }
                onClick={() => save(edit)}
              >
                {saving ? <Spinner /> : 'Save'}
              </button>
            </>
          }
        >
          {!edit.id && (
            <Field label="Hostel" required>
              <Select
                className="input"
                aria-label="Staff hostel"
                value={edit.hostelId}
                onChange={(e) =>
                  setEdit((s: any) => ({ ...s, hostelId: e.target.value, shiftId: '' }))
                }
              >
                {hostels.opts.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </Select>
            </Field>
          )}
          <Field label="Full name" required>
            <input
              className="input"
              maxLength={120}
              aria-label="Full name"
              value={edit.fullName}
              onChange={(e) => set('fullName', e.target.value)}
            />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Role" required>
              <Select
                className="input"
                aria-label="Designation"
                value={edit.designation}
                onChange={(e) => set('designation', e.target.value)}
              >
                {DESIGNATIONS.map((s) => (
                  <option key={s} value={s}>
                    {label(s)}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Employee code">
              <input
                className="input"
                maxLength={30}
                disabled={!!edit.id}
                placeholder="Auto"
                value={edit.employeeCode}
                onChange={(e) => set('employeeCode', e.target.value)}
              />
            </Field>
            <Field label="Mobile">
              <input
                className="input"
                inputMode="tel"
                value={edit.mobile}
                onChange={(e) => set('mobile', e.target.value)}
              />
            </Field>
            <Field label="Email">
              <input
                className="input"
                type="email"
                value={edit.email}
                onChange={(e) => set('email', e.target.value)}
              />
            </Field>
            <Field label="Joining date" required>
              <input
                className="input"
                type="date"
                value={edit.joiningDate}
                onChange={(e) => set('joiningDate', e.target.value)}
              />
            </Field>
            <Field label="Base salary per month (₹)" required>
              <input
                className="input"
                type="number"
                min={0}
                step="0.01"
                aria-label="Base salary"
                value={edit.baseSalary}
                onChange={(e) => set('baseSalary', e.target.value)}
              />
            </Field>
            <Field label="Shift">
              <Select
                className="input"
                aria-label="Shift"
                value={edit.shiftId}
                onChange={(e) => set('shiftId', e.target.value)}
              >
                <option value="">No shift</option>
                {shifts.data.rows.map((s: any) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.start_time}–{s.end_time})
                  </option>
                ))}
              </Select>
            </Field>
            {edit.id && (
              <Field label="Status">
                <Select
                  className="input"
                  aria-label="Staff status"
                  value={edit.status}
                  onChange={(e) => set('status', e.target.value)}
                >
                  {STAFF_STATUS.map((s) => (
                    <option key={s} value={s}>
                      {label(s)}
                    </option>
                  ))}
                </Select>
              </Field>
            )}
          </div>
          <Field label="Notes">
            <input
              className="input"
              maxLength={500}
              value={edit.notes}
              onChange={(e) => set('notes', e.target.value)}
            />
          </Field>
        </Modal>
      )}
      <DeleteDialog
        target={del ? { id: del.id, name: String(del?.full_name ?? '') } : null}
        entity={'staff'}
        singular={'staff member'}
        onDelete={(id) => dispatch(deleteStaff(id)).unwrap()}
        onDeleted={() => {
          toast('success', 'Staff member deleted');
          refresh();
        }}
        onClose={() => setDel(null)}
      />
    </>
  );
}
