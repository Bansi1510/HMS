import { useCallback, useEffect, useState } from 'react';
import { Grid } from '../../components/ui/Grid';
import { useAppDispatch, useAppSelector } from '../../store/hooks';
import {
  createMessPlan,
  deleteMessPlan,
  fetchMessPlans,
  updateMessPlan,
} from '../../slices/messPlan/thunk';
import { selectMessPlans } from '../../slices/messPlan/reducer';
import { useAuth } from '../../lib/auth';
import { useToast } from '../../components/ui/Toast';
import { Confirm, Modal } from '../../components/ui/Modal';
import {
  Badge,
  Empty,
  ErrorState,
  Field,
  PageHeader,
  Pagination,
  Skeleton,
  Spinner,
  errMsg,
} from '../../components/ui/Common';
import { inr } from '../finance/shared';
import { Bar, MEALS, cap, useHostelPick } from './shared';

const blank = {
  hostelId: '',
  name: '',
  description: '',
  monthlyPrice: '',
  hasBreakfast: true,
  hasLunch: true,
  hasSnacks: false,
  hasDinner: true,
  isActive: true,
};
const flag = (m: string) => `has${cap(m)}` as keyof typeof blank;

export default function MessPlans() {
  const { can } = useAuth();
  const { toast } = useToast();
  const dispatch = useAppDispatch();
  const { hostelId, select, hostels } = useHostelPick(true);
  const [page, setPage] = useState(1);
  const [edit, setEdit] = useState<any>(null);
  const [del, setDel] = useState<any>(null);
  const q = useAppSelector(selectMessPlans);
  const refresh = useCallback(
    () => void dispatch(fetchMessPlans({ hostelId, page, limit: 10 })),
    [dispatch, hostelId, page],
  );
  useEffect(refresh, [refresh]);
  const [saving, setSaving] = useState(false);
  const [removing, setRemoving] = useState(false);
  const save = (f: any) => {
    {
      const body = {
        name: f.name.trim(),
        description: f.description.trim() || null,
        monthlyPrice: f.monthlyPrice,
        hasBreakfast: f.hasBreakfast,
        hasLunch: f.hasLunch,
        hasSnacks: f.hasSnacks,
        hasDinner: f.hasDinner,
      };
      setSaving(true);
      dispatch(
        f.id
          ? updateMessPlan({ id: f.id, body: { ...body, isActive: f.isActive } })
          : createMessPlan({ ...body, hostelId: f.hostelId }),
      )
        .unwrap()
        .then(() => {
          toast('success', 'Mess plan saved');
          setEdit(null);
          refresh();
        })
        .catch((e) => toast('error', errMsg(e)))
        .finally(() => setSaving(false));
    }
  };
  const remove = (id: string) => {
    setRemoving(true);
    dispatch(deleteMessPlan(id))
      .unwrap()
      .then(() => {
        toast('success', 'Plan deleted');
        setDel(null);
        refresh();
      })
      .catch((e) => {
        toast('error', errMsg(e));
        setDel(null);
      })
      .finally(() => setRemoving(false));
  };
  const set = (k: string, v: any) => setEdit((s: any) => ({ ...s, [k]: v }));
  return (
    <>
      <PageHeader
        title="Mess plans"
        trail={['Mess']}
        actions={
          can('mess_plan.add') ? (
            <button
              className="btn-primary"
              onClick={() =>
                setEdit({ ...blank, hostelId: hostelId || hostels.opts[0]?.value || '' })
              }
            >
              Add plan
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
          <Empty title="No mess plans yet" />
        ) : (
          <>
            <Grid
              label="Mess plans"
              rows={q.data.rows}
              columns={[
                { key: 'name', title: 'Plan', render: (r: any) => <b>{r.name}</b> },
                { key: 'hostel', title: 'Hostel', render: (r: any) => r.hostel_name },
                {
                  key: 'meals',
                  title: 'Meals',
                  render: (r: any) => (
                    <span className="flex flex-wrap gap-1">
                      {MEALS.filter((m) => r[`has_${m}`]).map((m) => (
                        <Badge key={m} tone="info">
                          {cap(m)}
                        </Badge>
                      ))}
                    </span>
                  ),
                },
                {
                  key: 'price',
                  title: 'Per month',
                  align: 'right',
                  render: (r: any) => inr(r.monthly_price),
                },
                {
                  key: 'subs',
                  title: 'Students',
                  align: 'right',
                  render: (r: any) => r.subscribers,
                },
                {
                  key: 'status',
                  title: 'Status',
                  render: (r: any) => (
                    <Badge tone={r.is_active ? 'success' : 'muted'}>
                      {r.is_active ? 'active' : 'inactive'}
                    </Badge>
                  ),
                },
                {
                  key: '_a',
                  title: 'Actions',
                  align: 'right',
                  fixed: 'right',
                  sortable: false,
                  render: (r: any) => (
                    <div className="flex justify-end gap-1">
                      {can('mess_plan.edit') && (
                        <button
                          className="btn-light btn-sm"
                          onClick={() =>
                            setEdit({
                              id: r.id,
                              hostelId: r.hostel_id,
                              name: r.name,
                              description: r.description || '',
                              monthlyPrice: r.monthly_price,
                              hasBreakfast: r.has_breakfast,
                              hasLunch: r.has_lunch,
                              hasSnacks: r.has_snacks,
                              hasDinner: r.has_dinner,
                              isActive: r.is_active,
                            })
                          }
                        >
                          Edit
                        </button>
                      )}
                      {can('mess_plan.delete') && (
                        <button className="btn-light btn-sm text-danger" onClick={() => setDel(r)}>
                          Delete
                        </button>
                      )}
                    </div>
                  ),
                },
              ]}
            />
            <Pagination
              page={q.data.meta!.page}
              limit={q.data.meta!.limit}
              total={q.data.meta!.total}
              onPage={setPage}
            />
          </>
        )}
      </div>
      {edit && (
        <Modal
          open
          onClose={() => setEdit(null)}
          title={edit.id ? 'Edit mess plan' : 'New mess plan'}
          footer={
            <>
              <button className="btn-light" onClick={() => setEdit(null)}>
                Close
              </button>
              <button
                className="btn-primary"
                disabled={
                  saving ||
                  edit.name.trim().length < 2 ||
                  edit.monthlyPrice === '' ||
                  !edit.hostelId ||
                  !MEALS.some((m) => edit[flag(m)])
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
              <select
                className="input"
                aria-label="Plan hostel"
                value={edit.hostelId}
                onChange={(e) => set('hostelId', e.target.value)}
              >
                {hostels.opts.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </Field>
          )}
          <Field label="Name" required>
            <input
              className="input"
              maxLength={80}
              aria-label="Plan name"
              value={edit.name}
              onChange={(e) => set('name', e.target.value)}
            />
          </Field>
          <Field label="Price per month (₹)" required>
            <input
              className="input"
              type="number"
              min={0}
              step="0.01"
              aria-label="Monthly price"
              value={edit.monthlyPrice}
              onChange={(e) => set('monthlyPrice', e.target.value)}
            />
          </Field>
          <Field label="Meals included" required>
            <div className="flex flex-wrap gap-4">
              {MEALS.map((m) => (
                <label key={m} className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={!!edit[flag(m)]}
                    onChange={(e) => set(flag(m), e.target.checked)}
                  />
                  {cap(m)}
                </label>
              ))}
            </div>
          </Field>
          <Field label="Description">
            <input
              className="input"
              maxLength={200}
              value={edit.description}
              onChange={(e) => set('description', e.target.value)}
            />
          </Field>
          {edit.id && (
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={edit.isActive}
                onChange={(e) => set('isActive', e.target.checked)}
              />
              Active (new students can join)
            </label>
          )}
        </Modal>
      )}
      <Confirm
        open={!!del}
        danger
        title="Delete mess plan"
        message={`Delete "${del?.name}"? Students must have left the plan first.`}
        confirmText="Delete"
        busy={removing}
        onConfirm={() => remove(del.id)}
        onClose={() => setDel(null)}
      />
    </>
  );
}
