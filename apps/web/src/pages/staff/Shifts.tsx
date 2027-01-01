import { useCallback, useEffect, useState } from 'react';
import { DeleteDialog } from '../../components/ui/DeleteDialog';
import { usePageSize } from '../../hooks/usePageSize';
import { Grid } from '../../components/ui/Grid';
import Select from '../../components/ui/Select';
import { useAppDispatch, useAppSelector } from '../../store/hooks';
import { createShift, deleteShift, fetchShifts, updateShift } from '../../slices/shift/thunk';
import { selectShifts } from '../../slices/shift/reducer';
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
import { Bar, useHostelPick } from './shared';

const blank = { hostelId: '', name: '', startTime: '06:00', endTime: '14:00', isActive: true };

export default function Shifts() {
  const { can } = useAuth();
  const { toast } = useToast();
  const dispatch = useAppDispatch();
  const { hostelId, select, hostels } = useHostelPick(true);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = usePageSize();
  const [edit, setEdit] = useState<any>(null);
  const [del, setDel] = useState<any>(null);
  const [saving, setSaving] = useState(false);
  const q = useAppSelector(selectShifts);
  useEffect(() => setPage(1), [hostelId]);
  const refresh = useCallback(
    () => void dispatch(fetchShifts({ hostelId, page, limit: pageSize })),
    [dispatch, hostelId, page, pageSize],
  );
  useEffect(refresh, [refresh]);
  const set = (k: string, v: any) => setEdit((s: any) => ({ ...s, [k]: v }));
  const save = (f: any) => {
    setSaving(true);
    dispatch(
      f.id
        ? updateShift({
            id: f.id,
            body: {
              name: f.name.trim(),
              startTime: f.startTime,
              endTime: f.endTime,
              isActive: f.isActive,
            },
          })
        : createShift({
            hostelId: f.hostelId,
            name: f.name.trim(),
            startTime: f.startTime,
            endTime: f.endTime,
          }),
    )
      .unwrap()
      .then(() => {
        toast('success', 'Shift saved');
        setEdit(null);
        refresh();
      })
      .catch((e) => toast('error', errMsg(e)))
      .finally(() => setSaving(false));
  };
  return (
    <>
      <PageHeader
        title="Shifts"
        trail={['Staff']}
        actions={
          can('shift.add') ? (
            <button
              className="btn-primary"
              onClick={() =>
                setEdit({ ...blank, hostelId: hostelId || hostels.opts[0]?.value || '' })
              }
            >
              Add shift
            </button>
          ) : undefined
        }
      />
      <div className="card">
        <Bar>{select}</Bar>
        {q.status === 'idle' || (q.status === 'loading' && !q.data.rows.length) ? (
          <Skeleton />
        ) : q.status === 'error' ? (
          <ErrorState error={q.error} retry={refresh} />
        ) : !q.data.rows.length ? (
          <Empty title="No shifts yet" />
        ) : (
          <Grid
            label="Shifts"
            rows={q.data.rows}
            columns={[
              {
                key: '_a',
                title: 'Actions',
                sortable: false,
                render: (r: any) => (
                  <div className="flex gap-1">
                    {can('shift.edit') && (
                      <button
                        className="btn-light btn-sm"
                        onClick={() =>
                          setEdit({
                            id: r.id,
                            hostelId: r.hostel_id,
                            name: r.name,
                            startTime: r.start_time,
                            endTime: r.end_time,
                            isActive: r.is_active,
                          })
                        }
                      >
                        Edit
                      </button>
                    )}
                    {can('shift.delete') && (
                      <button className="btn-light btn-sm text-danger" onClick={() => setDel(r)}>
                        Delete
                      </button>
                    )}
                  </div>
                ),
              },
              { key: 'name', title: 'Shift', render: (r: any) => <b>{r.name}</b> },
              { key: 'hostel_name', title: 'Hostel', render: (r: any) => r.hostel_name },
              { key: 'start_time', title: 'Starts', render: (r: any) => r.start_time },
              { key: 'end_time', title: 'Ends', render: (r: any) => r.end_time },
              {
                key: 'is_active',
                title: 'Status',
                render: (r: any) => (
                  <Badge tone={r.is_active ? 'success' : 'muted'}>
                    {r.is_active ? 'active' : 'inactive'}
                  </Badge>
                ),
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
          title={edit.id ? 'Edit shift' : 'New shift'}
          footer={
            <>
              <button className="btn-light" onClick={() => setEdit(null)}>
                Close
              </button>
              <button
                className="btn-primary"
                disabled={saving || edit.name.trim().length < 2 || !edit.hostelId}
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
                aria-label="Shift hostel"
                value={edit.hostelId}
                onChange={(e) => set('hostelId', e.target.value)}
              >
                {hostels.opts.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </Select>
            </Field>
          )}
          <Field label="Name" required>
            <input
              className="input"
              maxLength={60}
              aria-label="Shift name"
              value={edit.name}
              onChange={(e) => set('name', e.target.value)}
            />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Starts" required>
              <input
                className="input"
                type="time"
                value={edit.startTime}
                onChange={(e) => set('startTime', e.target.value)}
              />
            </Field>
            <Field label="Ends" required>
              <input
                className="input"
                type="time"
                value={edit.endTime}
                onChange={(e) => set('endTime', e.target.value)}
              />
            </Field>
          </div>
          {edit.id && (
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={edit.isActive}
                onChange={(e) => set('isActive', e.target.checked)}
              />
              Active
            </label>
          )}
        </Modal>
      )}
      <DeleteDialog
        target={del ? { id: del.id, name: String(del?.name ?? '') } : null}
        entity={'shift'}
        singular={'shift'}
        onDelete={(id) => dispatch(deleteShift(id)).unwrap()}
        onDeleted={() => {
          toast('success', 'Shift deleted');
          refresh();
        }}
        onClose={() => setDel(null)}
      />
    </>
  );
}
