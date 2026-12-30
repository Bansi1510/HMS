import { useState } from 'react';
import { Grid } from '../../components/ui/Grid';
import { Link, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../lib/api';
import { uploadSigned } from '../../lib/upload';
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
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['student', id], queryFn: () => api<any>(`/students/${id}`) });
  const [tab, setTab] = useState<'profile' | 'guardians' | 'documents' | 'history'>('profile');
  const [status, setStatus] = useState<{ to: string; reason: string } | null>(null);
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ['student', id] });
    void qc.invalidateQueries({ queryKey: ['res', '/students'] });
  };
  const change = useMutation({
    mutationFn: () =>
      api(`/students/${id}/status`, { body: { status: status!.to, reason: status!.reason } }),
    onSuccess: () => {
      toast('success', 'Status updated');
      setStatus(null);
      refresh();
    },
    onError: (e) => toast('error', errMsg(e)),
  });
  if (q.isLoading) return <Skeleton rows={6} />;
  if (q.isError) return <ErrorState error={q.error} retry={() => void q.refetch()} />;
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
              <select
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
              </select>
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
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ['student-guardians', studentId],
    queryFn: () => api<any[]>(`/students/${studentId}/guardians`),
    enabled: can('guardian.view'),
  });
  const [add, setAdd] = useState(false);
  const [v, setV] = useState<Record<string, any>>({
    fullName: '',
    mobile: '',
    relation: 'father',
    isEmergency: false,
  });
  const [del, setDel] = useState<any>(null);
  const done = () => {
    void qc.invalidateQueries({ queryKey: ['student-guardians', studentId] });
    refresh();
  };
  const save = useMutation({
    mutationFn: () =>
      api(`/students/${studentId}/guardians`, {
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
    onSuccess: () => {
      toast('success', 'Guardian added');
      setAdd(false);
      done();
    },
    onError: (e) => toast('error', errMsg(e)),
  });
  const primary = useMutation({
    mutationFn: (l: any) =>
      api(`/students/${studentId}/guardians/${l.link_id}`, {
        method: 'PATCH',
        body: { isPrimary: true },
      }),
    onSuccess: done,
    onError: (e) => toast('error', errMsg(e)),
  });
  const unlink = useMutation({
    mutationFn: () => api(`/students/${studentId}/guardians/${del.link_id}`, { method: 'DELETE' }),
    onSuccess: () => {
      toast('success', 'Guardian unlinked');
      setDel(null);
      done();
    },
    onError: (e) => {
      toast('error', errMsg(e));
      setDel(null);
    },
  });
  if (q.isLoading) return <Skeleton />;
  if (q.isError) return <ErrorState error={q.error} retry={() => void q.refetch()} />;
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
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ['student-docs', studentId],
    queryFn: () => api<{ rows: any[] }>(`/student-documents?studentId=${studentId}&limit=100`),
    enabled: can('student_document.view'),
  });
  const [type, setType] = useState('id_proof');
  const [file, setFile] = useState<File | null>(null);
  const done = () => {
    void qc.invalidateQueries({ queryKey: ['student-docs', studentId] });
    void qc.invalidateQueries({ queryKey: ['res', '/student-documents'] });
    refresh();
  };
  const up = useMutation({
    mutationFn: async () => {
      const sig = await api<any>('/student-documents/signature', { body: { studentId } });
      const upload = await uploadSigned(sig, file!);
      return api('/student-documents', { body: { studentId, docType: type, upload } });
    },
    onSuccess: () => {
      toast('success', 'Document uploaded');
      setFile(null);
      done();
    },
    onError: (e) => toast('error', errMsg(e)),
  });
  if (q.isLoading) return <Skeleton />;
  if (q.isError) return <ErrorState error={q.error} retry={() => void q.refetch()} />;
  return (
    <div className="card">
      {can('student_document.add') && (
        <div className="flex flex-wrap items-end gap-2 border-b border-line p-3">
          <label className="block">
            <span className="mb-1 block text-xs text-muted">Type</span>
            <select className="input" value={type} onChange={(e) => setType(e.target.value)}>
              {DOC_TYPES.map(([k, n]) => (
                <option key={k} value={k}>
                  {n}
                </option>
              ))}
            </select>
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
  const [rej, setRej] = useState<any>(null);
  const [reason, setReason] = useState('');
  const verify = useMutation({
    mutationFn: (d: any) => api(`/student-documents/${d.id}/verify`, { body: {} }),
    onSuccess: () => {
      toast('success', 'Verified');
      onChange();
    },
    onError: (e) => toast('error', errMsg(e)),
  });
  const reject = useMutation({
    mutationFn: () => api(`/student-documents/${rej.id}/reject`, { body: { reason } }),
    onSuccess: () => {
      toast('success', 'Rejected');
      setRej(null);
      setReason('');
      onChange();
    },
    onError: (e) => toast('error', errMsg(e)),
  });
  const remove = useMutation({
    mutationFn: (d: any) => api(`/student-documents/${d.id}`, { method: 'DELETE' }),
    onSuccess: () => {
      toast('success', 'Deleted');
      onChange();
    },
    onError: (e) => toast('error', errMsg(e)),
  });
  const view = async (d: any) => {
    try {
      const l = await api<{ url: string }>(`/student-documents/${d.id}/url`);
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
                  <button className="btn-light btn-sm text-danger" onClick={() => remove.mutate(d)}>
                    Delete
                  </button>
                )}
              </div>
            ),
          },
        ]}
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
  const qc = useQueryClient();
  const [status, setStatus] = useState('pending');
  const q = useQuery({
    queryKey: ['student-docs-all', status],
    queryFn: () =>
      api<{ rows: any[] }>(`/student-documents?limit=100${status ? `&status=${status}` : ''}`),
  });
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
        {q.isLoading ? (
          <Skeleton />
        ) : q.isError ? (
          <ErrorState error={q.error} retry={() => void q.refetch()} />
        ) : (
          <DocTable
            rows={q.data!.rows}
            showStudent
            onChange={() => void qc.invalidateQueries({ queryKey: ['student-docs-all'] })}
          />
        )}
      </div>
    </>
  );
}
