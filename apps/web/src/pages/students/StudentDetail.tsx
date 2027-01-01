import { useCallback, useEffect, useState } from 'react';
import { DeleteDialog } from '../../components/ui/DeleteDialog';
import Select from '../../components/ui/Select';
import { Grid } from '../../components/ui/Grid';
import { Link, useParams } from 'react-router-dom';
import { useAppDispatch, useAppSelector } from '../../store/hooks';
import { useAction } from '../../hooks/useAction';
import {
  addGuardian,
  changeStudentStatus,
  deleteDocument,
  fetchAllDocuments,
  fetchDocumentUrl,
  fetchGuardians,
  fetchStudent,
  fetchStudentDocuments,
  rejectDocument,
  setPrimaryGuardian,
  unlinkGuardian,
  uploadStudentDocument,
  verifyDocument,
} from '../../slices/studentDetail/thunk';
import {
  selectAllDocs,
  selectGuardians,
  selectStudent,
  selectStudentDocs,
} from '../../slices/studentDetail/reducer';
import { useAuth } from '../../lib/auth';
import { useToast } from '../../components/ui/Toast';
import { Modal, Confirm } from '../../components/ui/Modal';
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
import { FieldInput } from '../infrastructure/Resource';
import { StatusBadge } from './Students';

const date = (d?: string | null) =>
  d
    ? new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
    : '—';
const DOC_TYPES = [
  ['photo', 'Photo'],
  ['id_proof', 'ID proof'],
  ['address_proof', 'Address proof'],
  ['admission_letter', 'Admission letter'],
  ['college_id', 'College ID'],
  ['medical', 'Medical'],
  ['other', 'Other'],
];
const label = (t: string) => DOC_TYPES.find((x) => x[0] === t)?.[1] ?? t;

export default function StudentDetail() {
  const { id } = useParams();
  const { can } = useAuth();
  const { toast } = useToast();
  const dispatch = useAppDispatch();
  const q = useAppSelector(selectStudent);
  const refresh = useCallback(() => void dispatch(fetchStudent(id!)), [dispatch, id]);
  useEffect(() => refresh(), [refresh]);
  const [tab, setTab] = useState<'profile' | 'guardians' | 'documents' | 'history'>('profile');
  const [status, setStatus] = useState<{ to: string; reason: string } | null>(null);
  const change = useAction(
    () =>
      dispatch(
        changeStudentStatus({ id: id!, status: status!.to, reason: status!.reason }),
      ).unwrap(),
    {
      onSuccess: () => {
        toast('success', 'Status updated');
        setStatus(null);
        refresh();
      },
      onError: (e) => toast('error', errMsg(e)),
    },
  );
  if (q.status === 'error') return <ErrorState error={q.error} retry={refresh} />;
  if (!q.data) return <Skeleton rows={6} />;
  const s = q.data;
  return (
    <>
      <PageHeader
        title={s.full_name}
        trail={['Students']}
        actions={
          <>
            <Link className="btn-light" to="/students">
              Back
            </Link>
            {can('student.edit') && (
              <Select
                className="input w-auto"
                aria-label="Change status"
                value=""
                onChange={(e) => e.target.value && setStatus({ to: e.target.value, reason: '' })}
              >
                <option value="">Change status…</option>
                {['active', 'inactive', 'blocked', 'alumni']
                  .filter((x) => x !== s.status)
                  .map((x) => (
                    <option key={x}>{x}</option>
                  ))}
              </Select>
            )}
          </>
        }
      />
      <div className="card mb-4 flex flex-wrap items-center gap-4 p-4">
        <div>
          <div className="text-xs text-muted">Admission no.</div>
          <b>{s.admission_no}</b>
        </div>
        <div>
          <div className="text-xs text-muted">Status</div>
          <StatusBadge s={s.status} />
        </div>
        <div>
          <div className="text-xs text-muted">Hostel</div>
          {s.hostel_name ?? 'Unassigned'}
        </div>
        <div>
          <div className="text-xs text-muted">Joined</div>
          {date(s.joined_on)}
        </div>
      </div>
      <div className="mb-4 flex gap-1 border-b border-line" role="tablist">
        {(['profile', 'guardians', 'documents', 'history'] as const).map((t) => (
          <button
            key={t}
            role="tab"
            aria-selected={tab === t}
            className={`-mb-px border-b-2 px-4 py-2 font-medium capitalize ${tab === t ? 'border-primary text-primary' : 'border-transparent text-muted hover:text-ink'}`}
            onClick={() => setTab(t)}
          >
            {t}
          </button>
        ))}
      </div>
      {tab === 'profile' && (
        <div className="card p-5">
          <dl className="grid gap-3 sm:grid-cols-3">
            {[
              ['Gender', s.gender],
              ['Date of birth', date(s.dob)],
              ['Mobile', s.mobile],
              ['Email', s.email],
              ['Blood group', s.blood_group],
              ['College', s.institution],
              ['Course', s.course],
              ['Year', s.year_of_study],
              ['Address', [s.address, s.city, s.state, s.pincode].filter(Boolean).join(', ')],
            ].map(([k, v]) => (
              <div key={k as string}>
                <dt className="text-xs text-muted">{k}</dt>
                <dd className="capitalize-first">{v || '—'}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-4 text-xs text-muted">Edit personal details from the Students list.</p>
        </div>
      )}
      {tab === 'guardians' && <Guardians studentId={s.id} refresh={refresh} />}
      {tab === 'documents' && <Documents studentId={s.id} refresh={refresh} />}
      {tab === 'history' && (
        <div className="card overflow-x-auto">
          <Grid
            label="Status history"
            rows={s.history.map((h: any, i: number) => ({ __i: i, ...h }))}
            keyField="__i"
            columns={[
              { key: 'created_at', title: 'When', render: (h: any) => date(h.created_at) },
              { key: 'from_status', title: 'From', render: (h: any) => h.from_status ?? '—' },
              {
                key: 'to_status',
                title: 'To',
                render: (h: any) => <StatusBadge s={h.to_status} />,
              },
              { key: 'reason', title: 'Reason' },
            ]}
          />
        </div>
      )}
      <Modal
        open={!!status}
        onClose={() => setStatus(null)}
        title={`Mark as ${status?.to ?? ''}`}
        footer={
          <>
            <button className="btn-light" onClick={() => setStatus(null)}>
              Cancel
            </button>
            <button
              className="btn-primary"
              disabled={change.isPending || (status?.reason.trim().length ?? 0) < 5}
              onClick={() => change.mutate()}
            >
              Confirm
            </button>
          </>
        }
      >
        <Field label="Reason (recorded in history)" required>
          <input
            className="input"
            value={status?.reason ?? ''}
            maxLength={300}
            onChange={(e) => setStatus({ ...status!, reason: e.target.value })}
          />
        </Field>
      </Modal>
    </>
  );
}

function Guardians({ studentId, refresh }: { studentId: string; refresh: () => void }) {
  const { can } = useAuth();
  const { toast } = useToast();
  const dispatch = useAppDispatch();
  const q = useAppSelector(selectGuardians);
  const canView = can('guardian.view');
  const load = useCallback(() => void dispatch(fetchGuardians(studentId)), [dispatch, studentId]);
  useEffect(() => {
    if (canView) load();
  }, [canView, load]);
  const [add, setAdd] = useState(false);
  const [v, setV] = useState<Record<string, any>>({
    fullName: '',
    mobile: '',
    relation: 'father',
    isEmergency: false,
  });
  const [del, setDel] = useState<any>(null);
  const done = () => {
    if (canView) load();
    refresh();
  };
  const save = useAction(
    () =>
      dispatch(
        addGuardian({
          id: studentId,
          body: {
            guardian: {
              fullName: v.fullName,
              mobile: v.mobile,
              ...(v.email ? { email: v.email } : {}),
            },
            relation: v.relation,
            isEmergency: !!v.isEmergency,
          },
        }),
      ).unwrap(),
    {
      onSuccess: () => {
        toast('success', 'Guardian added');
        setAdd(false);
        done();
      },
      onError: (e) => toast('error', errMsg(e)),
    },
  );
  const primary = useAction(
    (l: any) => dispatch(setPrimaryGuardian({ id: studentId, linkId: l.link_id })).unwrap(),
    { onSuccess: done, onError: (e) => toast('error', errMsg(e)) },
  );
  const unlink = useAction(
    () => dispatch(unlinkGuardian({ id: studentId, linkId: del.link_id })).unwrap(),
    {
      onSuccess: () => {
        toast('success', 'Guardian unlinked');
        setDel(null);
        done();
      },
      onError: (e) => {
        toast('error', errMsg(e));
        setDel(null);
      },
    },
  );
  if (canView && q.status === 'error') return <ErrorState error={q.error} retry={load} />;
  if (canView && !q.data) return <Skeleton />;
  return (
    <div className="card">
      <div className="flex justify-between border-b border-line p-3">
        <b className="text-heading">Guardians</b>
        {can('guardian.add') && (
          <button className="btn-primary btn-sm" onClick={() => setAdd(true)}>
            Add guardian
          </button>
        )}
      </div>
      {!q.data?.length ? (
        <Empty title="No guardians linked" />
      ) : (
        <Grid
          label="Guardians"
          rows={q.data}
          keyField="link_id"
          columns={[
            {
              key: 'full_name',
              title: 'Name',
              minWidth: 150,
              render: (g: any) => <span className="font-medium text-heading">{g.full_name}</span>,
            },
            {
              key: 'relation',
              title: 'Relation',
              render: (g: any) => <span className="capitalize">{g.relation}</span>,
            },
            { key: 'mobile', title: 'Mobile' },
            {
              key: 'is_primary',
              title: 'Flags',
              sortable: false,
              render: (g: any) => (
                <>
                  {g.is_primary && <Badge>Primary</Badge>}{' '}
                  {g.is_emergency && <Badge tone="warning">Emergency</Badge>}
                </>
              ),
            },
            {
              key: '_actions',
              title: '',
              sortable: false,
              align: 'right',
              fixed: 'right',
              minWidth: 190,
              render: (g: any) => (
                <div className="flex justify-end gap-1">
                  {!g.is_primary && can('guardian.edit') && (
                    <button className="btn-light btn-sm" onClick={() => primary.mutate(g)}>
                      Make primary
                    </button>
                  )}
                  {can('guardian.delete') && (
                    <button className="btn-light btn-sm text-danger" onClick={() => setDel(g)}>
                      Unlink
                    </button>
                  )}
                </div>
              ),
            },
          ]}
        />
      )}
      <Modal
        open={add}
        onClose={() => setAdd(false)}
        title="Add guardian"
        footer={
          <>
            <button className="btn-light" onClick={() => setAdd(false)}>
              Cancel
            </button>
            <button
              className="btn-primary"
              disabled={
                save.isPending || !v.fullName.trim() || !v.mobile.trim() || !v.relation.trim()
              }
              onClick={() => save.mutate()}
            >
              Save
            </button>
          </>
        }
      >
        <div className="grid gap-x-3 sm:grid-cols-2">
          <FieldInput
            f={{ key: 'fullName', label: 'Full name', required: true }}
            form={v}
            setForm={setV}
          />
          <FieldInput
            f={{ key: 'mobile', label: 'Mobile', required: true }}
            form={v}
            setForm={setV}
          />
          <FieldInput
            f={{ key: 'relation', label: 'Relation', required: true }}
            form={v}
            setForm={setV}
          />
          <FieldInput f={{ key: 'email', label: 'Email' }} form={v} setForm={setV} />
        </div>
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={!!v.isEmergency}
            onChange={(e) => setV({ ...v, isEmergency: e.target.checked })}
          />
          Emergency contact
        </label>
      </Modal>
      <Confirm
        open={!!del}
        danger
        title="Unlink guardian"
        message={`Unlink ${del?.full_name} from this student? The guardian record is kept.`}
        confirmText="Unlink"
        busy={unlink.isPending}
        onConfirm={() => unlink.mutate()}
        onClose={() => setDel(null)}
      />
    </div>
  );
}

function Documents({ studentId, refresh }: { studentId: string; refresh: () => void }) {
  const { can } = useAuth();
  const { toast } = useToast();
  const dispatch = useAppDispatch();
  const q = useAppSelector(selectStudentDocs);
  const canView = can('student_document.view');
  const load = useCallback(
    () => void dispatch(fetchStudentDocuments(studentId)),
    [dispatch, studentId],
  );
  useEffect(() => {
    if (canView) load();
  }, [canView, load]);
  const [type, setType] = useState('id_proof');
  const [file, setFile] = useState<File | null>(null);
  const done = () => {
    if (canView) load();
    refresh();
  };
  const up = useAction(
    () => dispatch(uploadStudentDocument({ studentId, docType: type, file: file! })).unwrap(),
    {
      onSuccess: () => {
        toast('success', 'Document uploaded');
        setFile(null);
        done();
      },
      onError: (e) => toast('error', errMsg(e)),
    },
  );
  if (canView && q.status === 'error') return <ErrorState error={q.error} retry={load} />;
  if (canView && !q.data) return <Skeleton />;
  return (
    <div className="card">
      {can('student_document.add') && (
        <div className="flex flex-wrap items-end gap-2 border-b border-line p-3">
          <label className="block">
            <span className="mb-1 block text-xs text-muted">Type</span>
            <Select className="input" value={type} onChange={(e) => setType(e.target.value)}>
              {DOC_TYPES.map(([k, n]) => (
                <option key={k} value={k}>
                  {n}
                </option>
              ))}
            </Select>
          </label>
          <label className="block">
            <span className="mb-1 block text-xs text-muted">File (image or PDF, max 5 MB)</span>
            <input
              className="input"
              type="file"
              accept="image/png,image/jpeg,image/webp,application/pdf"
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            />
          </label>
          <button
            className="btn-primary"
            disabled={!file || up.isPending}
            onClick={() => up.mutate()}
          >
            {up.isPending ? <Spinner /> : 'Upload'}
          </button>
        </div>
      )}
      <DocTable rows={q.data?.rows ?? []} onChange={done} showStudent={false} />
    </div>
  );
}
export function DocTable({
  rows,
  onChange,
  showStudent,
}: {
  rows: any[];
  onChange: () => void;
  showStudent: boolean;
}) {
  const { can } = useAuth();
  const { toast } = useToast();
  const dispatch = useAppDispatch();
  const [rej, setRej] = useState<any>(null);
  const [reason, setReason] = useState('');
  const verify = useAction((d: any) => dispatch(verifyDocument(d.id)).unwrap(), {
    onSuccess: () => {
      toast('success', 'Verified');
      onChange();
    },
    onError: (e) => toast('error', errMsg(e)),
  });
  const reject = useAction(() => dispatch(rejectDocument({ id: rej.id, reason })).unwrap(), {
    onSuccess: () => {
      toast('success', 'Rejected');
      setRej(null);
      setReason('');
      onChange();
    },
    onError: (e) => toast('error', errMsg(e)),
  });
  const [delDoc, setDelDoc] = useState<any>(null);
  const view = async (d: any) => {
    try {
      const l = await dispatch(fetchDocumentUrl(d.id)).unwrap();
      window.open(l.url, '_blank', 'noopener,noreferrer');
    } catch (e) {
      toast('error', errMsg(e));
    }
  };
  if (!rows.length) return <Empty title="No documents" />;
  return (
    <>
      <Grid
        label="Documents"
        rows={rows}
        columns={[
          ...(showStudent
            ? [
                {
                  key: 'student_name',
                  title: 'Student',
                  minWidth: 160,
                  render: (d: any) => (
                    <>
                      <Link className="text-primary" to={`/students/${d.student_id}`}>
                        {d.student_name}
                      </Link>
                      <div className="text-xs text-muted">{d.admission_no}</div>
                    </>
                  ),
                },
              ]
            : []),
          {
            key: 'doc_type',
            title: 'Type',
            render: (d: any) => <span className="font-medium">{label(d.doc_type)}</span>,
          },
          {
            key: 'original_filename',
            title: 'File',
            render: (d: any) => <span className="text-xs text-muted">{d.original_filename}</span>,
          },
          { key: 'created_at', title: 'Uploaded', render: (d: any) => date(d.created_at) },
          {
            key: 'status',
            title: 'Status',
            render: (d: any) => (
              <>
                <Badge
                  tone={
                    d.status === 'verified'
                      ? 'success'
                      : d.status === 'rejected'
                        ? 'danger'
                        : 'warning'
                  }
                >
                  {d.status}
                </Badge>
                {d.reject_reason && <div className="text-xs text-danger">{d.reject_reason}</div>}
              </>
            ),
          },
          {
            key: '_actions',
            title: '',
            sortable: false,
            align: 'right',
            fixed: 'right',
            minWidth: 220,
            render: (d: any) => (
              <div className="flex justify-end gap-1">
                {can('student_document.view') && (
                  <button className="btn-light btn-sm" onClick={() => void view(d)}>
                    View
                  </button>
                )}
                {d.status === 'pending' && can('student_document.verify_documents') && (
                  <>
                    <button className="btn-light btn-sm" onClick={() => verify.mutate(d)}>
                      Verify
                    </button>
                    <button className="btn-light btn-sm text-danger" onClick={() => setRej(d)}>
                      Reject
                    </button>
                  </>
                )}
                {d.status !== 'verified' && can('student_document.delete') && (
                  <button className="btn-light btn-sm text-danger" onClick={() => setDelDoc(d)}>
                    Delete
                  </button>
                )}
              </div>
            ),
          },
        ]}
      />
      <DeleteDialog
        target={delDoc ? { id: delDoc.id, name: String(delDoc.original_filename ?? '') } : null}
        entity="student_document"
        singular="document"
        onDelete={(id) => dispatch(deleteDocument(id)).unwrap()}
        onDeleted={() => {
          toast('success', 'Deleted');
          onChange();
        }}
        onClose={() => setDelDoc(null)}
      />
      <Modal
        open={!!rej}
        onClose={() => setRej(null)}
        title="Reject document"
        footer={
          <>
            <button className="btn-light" onClick={() => setRej(null)}>
              Cancel
            </button>
            <button
              className="btn-primary"
              disabled={reject.isPending || reason.trim().length < 5}
              onClick={() => reject.mutate()}
            >
              Reject
            </button>
          </>
        }
      >
        <Field label="Reason (shown to staff)" required>
          <input
            className="input"
            value={reason}
            maxLength={300}
            onChange={(e) => setReason(e.target.value)}
          />
        </Field>
      </Modal>
    </>
  );
}
export function StudentDocuments() {
  const dispatch = useAppDispatch();
  const [status, setStatus] = useState('pending');
  const q = useAppSelector(selectAllDocs);
  const load = useCallback(() => void dispatch(fetchAllDocuments(status)), [dispatch, status]);
  useEffect(() => load(), [load]);
  return (
    <>
      <PageHeader title="Student Documents" trail={['Students']} />
      <div className="mb-3 flex gap-2">
        {['pending', 'verified', 'rejected', ''].map((s) => (
          <button
            key={s}
            className={`btn-sm capitalize ${status === s ? 'btn-primary' : 'btn-light'}`}
            onClick={() => setStatus(s)}
          >
            {s || 'all'}
          </button>
        ))}
      </div>
      <div className="card">
        {q.status === 'error' ? (
          <ErrorState error={q.error} retry={load} />
        ) : !q.data ? (
          <Skeleton />
        ) : (
          <DocTable rows={q.data.rows} showStudent onChange={load} />
        )}
      </div>
    </>
  );
}
