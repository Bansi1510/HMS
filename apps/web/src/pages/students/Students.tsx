import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAppDispatch } from '../../store/hooks';
import { useAction } from '../../hooks/useAction';
import { admissionAction } from '../../slices/student/thunk';
import { useAuth } from '../../lib/auth';
import { useToast } from '../../components/ui/Toast';
import { Modal } from '../../components/ui/Modal';
import { Badge, Field, Spinner, errMsg } from '../../components/ui/Common';
import Resource, { FieldInput, type FieldDef } from '../infrastructure/Resource';

const tone = (s: string) =>
  (
    ({
      active: 'success',
      approved: 'success',
      admitted: 'success',
      verified: 'success',
      submitted: 'info',
      pending: 'warning',
      inactive: 'muted',
      alumni: 'muted',
      blocked: 'danger',
      rejected: 'danger',
      cancelled: 'muted',
    }) as Record<string, any>
  )[s] || 'muted';
export const StatusBadge = ({ s }: { s: string }) => <Badge tone={tone(s)}>{s}</Badge>;
const clean = (o: Record<string, any>) =>
  Object.fromEntries(
    Object.entries(o).filter(([, x]) => x !== '' && x !== undefined && x !== null),
  );
const hostelOpt = { path: '/hostels', label: (r: any) => r.name };
const GENDER: FieldDef = {
  key: 'gender',
  label: 'Gender',
  type: 'select',
  options: [
    { value: 'male', label: 'Male' },
    { value: 'female', label: 'Female' },
    { value: 'other', label: 'Other' },
  ],
};
const person: FieldDef[] = [
  { key: 'fullName', label: 'Full name', required: true },
  GENDER,
  { key: 'dob', label: 'Date of birth', type: 'date', required: true },
  { key: 'mobile', label: 'Mobile', hint: '10 digits or +country code' },
  { key: 'email', label: 'Email' },
  { key: 'institution', label: 'College / institution' },
  { key: 'course', label: 'Course' },
  { key: 'yearOfStudy', label: 'Year of study', type: 'number', min: 1, max: 12 },
];

export function Students() {
  return (
    <Resource
      title="Students"
      trail={['Students']}
      perm="student"
      path="/students"
      singular="Student"
      deleteHint="Only inactive or alumni students can be deleted; their records are kept."
      searchable
      blank={{
        fullName: '',
        gender: 'male',
        dob: '',
        mobile: '',
        email: '',
        institution: '',
        course: '',
        yearOfStudy: '',
        hostelId: '',
      }}
      columns={[
        { label: 'Adm. no.', render: (r) => <span className="font-medium">{r.admission_no}</span> },
        {
          label: 'Name',
          render: (r) => (
            <Link className="font-medium text-primary" to={`/students/${r.id}`}>
              {r.full_name}
            </Link>
          ),
        },
        { label: 'Mobile', render: (r) => r.mobile },
        {
          label: 'Hostel',
          render: (r) => r.hostel_name ?? <span className="text-muted">Unassigned</span>,
        },
        { label: 'Course', render: (r) => r.course },
        { label: 'Status', render: (r) => <StatusBadge s={r.status} /> },
      ]}
      fields={[
        ...person,
        {
          key: 'hostelId',
          label: 'Hostel',
          remote: hostelOpt,
          hint: 'Optional — can be set later',
        },
      ]}
      filters={[
        { key: 'hostelId', label: 'Hostels', remote: hostelOpt },
        {
          key: 'status',
          label: 'Statuses',
          options: ['active', 'inactive', 'blocked', 'alumni'].map((x) => ({ value: x, label: x })),
        },
      ]}
      toForm={(r) => ({
        fullName: r.full_name,
        gender: r.gender,
        dob: r.dob,
        mobile: r.mobile ?? '',
        email: r.email ?? '',
        institution: r.institution ?? '',
        course: r.course ?? '',
        yearOfStudy: r.year_of_study ?? '',
        hostelId: r.hostel_id ?? '',
      })}
      toBody={(f) => ({
        ...clean({
          fullName: f.fullName,
          gender: f.gender,
          dob: f.dob,
          mobile: f.mobile,
          email: f.email,
          institution: f.institution,
          course: f.course,
          yearOfStudy: f.yearOfStudy ? Number(f.yearOfStudy) : undefined,
        }),
        hostelId: f.hostelId || null,
      })}
    />
  );
}
export function Guardians() {
  return (
    <Resource
      title="Guardians"
      trail={['Students']}
      perm="guardian"
      path="/guardians"
      singular="Guardian"
      deleteHint="A guardian linked to a student cannot be deleted."
      readOnlyAdd={false}
      blank={{ fullName: '', mobile: '', email: '', occupation: '', address: '' }}
      columns={[
        { label: 'Name', render: (r) => <b className="text-heading">{r.full_name}</b> },
        { label: 'Mobile', render: (r) => r.mobile },
        { label: 'Email', render: (r) => r.email },
        { label: 'Occupation', render: (r) => r.occupation },
        { label: 'Students', render: (r) => r.students },
      ]}
      fields={[
        { key: 'fullName', label: 'Full name', required: true },
        { key: 'mobile', label: 'Mobile', required: true },
        { key: 'email', label: 'Email' },
        { key: 'occupation', label: 'Occupation' },
        { key: 'address', label: 'Address', type: 'textarea' },
      ]}
      toForm={(r) => ({
        fullName: r.full_name,
        mobile: r.mobile,
        email: r.email ?? '',
        occupation: r.occupation ?? '',
        address: r.address ?? '',
      })}
      toBody={(f) => clean(f)}
    />
  );
}

type Act = { kind: 'approve' | 'reject' | 'cancel' | 'admit'; row: any } | null;
function AdmissionAction({ act, onClose }: { act: NonNullable<Act>; onClose: () => void }) {
  const { toast } = useToast();
  const [text, setText] = useState('');
  const [joined, setJoined] = useState(act.row.expected_join_date ?? '');
  const need = act.kind === 'reject' || act.kind === 'cancel';
  const dispatch = useAppDispatch();
  const go = useAction(
    () =>
      dispatch(
        admissionAction({
          id: act.row.id,
          kind: act.kind,
          body:
            act.kind === 'admit'
              ? clean({ joinedOn: joined })
              : act.kind === 'approve'
                ? clean({ note: text })
                : { reason: text },
        }),
      ).unwrap(),
    {
      onSuccess: (r: any) => {
        toast('success', act.kind === 'admit' ? `Admitted as ${r.student.admission_no}` : 'Done');
        onClose();
      },
      onError: (e) => toast('error', errMsg(e)),
    },
  );
  const title = {
    approve: 'Approve application',
    reject: 'Reject application',
    cancel: 'Cancel application',
    admit: 'Admit student',
  }[act.kind];
  return (
    <Modal
      open
      onClose={onClose}
      title={`${title} — ${act.row.full_name}`}
      footer={
        <>
          <button className="btn-light" onClick={onClose}>
            Close
          </button>
          <button
            className={need ? 'btn-primary bg-danger' : 'btn-primary'}
            disabled={go.isPending || (need && text.trim().length < 5)}
            onClick={() => go.mutate()}
          >
            {go.isPending ? <Spinner /> : title}
          </button>
        </>
      }
    >
      {act.kind === 'admit' ? (
        <>
          <p className="mb-3 text-sm text-muted">
            Creates the student record and the guardian from this application.
          </p>
          <Field label="Joining date">
            <input
              className="input"
              type="date"
              value={joined}
              onChange={(e) => setJoined(e.target.value)}
            />
          </Field>
        </>
      ) : (
        <Field label={need ? 'Reason' : 'Note (optional)'} required={need}>
          <input
            className="input"
            value={text}
            maxLength={300}
            onChange={(e) => setText(e.target.value)}
          />
        </Field>
      )}
    </Modal>
  );
}
export function Admissions() {
  const { can } = useAuth();
  const [act, setAct] = useState<Act>(null);
  return (
    <>
      <Resource
        title="Admissions"
        trail={['Students']}
        perm="student_admission"
        path="/admissions"
        singular="Application"
        deleteHint=""
        readOnlyAdd={false}
        blank={{
          fullName: '',
          gender: 'male',
          dob: '',
          mobile: '',
          email: '',
          institution: '',
          course: '',
          guardianName: '',
          guardianMobile: '',
          guardianRelation: 'father',
          hostelId: '',
          expectedJoinDate: '',
          notes: '',
        }}
        columns={[
          {
            label: 'Application',
            render: (r) => <span className="font-medium">{r.application_no}</span>,
          },
          { label: 'Applicant', render: (r) => <b className="text-heading">{r.full_name}</b> },
          { label: 'Mobile', render: (r) => r.mobile },
          { label: 'Preferred hostel', render: (r) => r.hostel_name },
          { label: 'Joining', render: (r) => r.expected_join_date },
          { label: 'Status', render: (r) => <StatusBadge s={r.status} /> },
        ]}
        fields={[
          ...person.filter((f) => f.key !== 'email'),
          { key: 'guardianName', label: 'Guardian name' },
          { key: 'guardianMobile', label: 'Guardian mobile' },
          { key: 'guardianRelation', label: 'Relation' },
          { key: 'hostelId', label: 'Preferred hostel', remote: hostelOpt },
          { key: 'expectedJoinDate', label: 'Expected joining', type: 'date' },
          { key: 'notes', label: 'Notes', type: 'textarea' },
        ]}
        filters={[
          {
            key: 'status',
            label: 'Statuses',
            options: ['submitted', 'approved', 'admitted', 'rejected', 'cancelled'].map((x) => ({
              value: x,
              label: x,
            })),
          },
        ]}
        toForm={(r) => ({
          fullName: r.full_name,
          gender: r.gender,
          dob: r.dob,
          mobile: r.mobile ?? '',
          institution: r.institution ?? '',
          course: r.course ?? '',
          yearOfStudy: r.year_of_study ?? '',
          guardianName: r.guardian_name ?? '',
          guardianMobile: r.guardian_mobile ?? '',
          guardianRelation: r.guardian_relation ?? '',
          hostelId: r.hostel_id ?? '',
          expectedJoinDate: r.expected_join_date ?? '',
          notes: r.notes ?? '',
        })}
        toBody={(f) => ({
          ...clean({
            fullName: f.fullName,
            gender: f.gender,
            dob: f.dob,
            mobile: f.mobile,
            institution: f.institution,
            course: f.course,
            yearOfStudy: f.yearOfStudy ? Number(f.yearOfStudy) : undefined,
            guardianName: f.guardianName,
            guardianMobile: f.guardianMobile,
            guardianRelation: f.guardianRelation,
            expectedJoinDate: f.expectedJoinDate,
            notes: f.notes,
          }),
          hostelId: f.hostelId || null,
        })}
        rowActions={(r, refresh) => {
          void refresh;
          return (
            <>
              {r.status === 'submitted' && can('student_admission.approve') && (
                <button
                  className="btn-light btn-sm"
                  onClick={() => setAct({ kind: 'approve', row: r })}
                >
                  Approve
                </button>
              )}
              {r.status === 'approved' && can('student.add') && (
                <button
                  className="btn-primary btn-sm"
                  onClick={() => setAct({ kind: 'admit', row: r })}
                >
                  Admit
                </button>
              )}
              {['submitted', 'approved'].includes(r.status) && can('student_admission.reject') && (
                <button
                  className="btn-light btn-sm text-danger"
                  onClick={() => setAct({ kind: 'reject', row: r })}
                >
                  Reject
                </button>
              )}
              {['submitted', 'approved'].includes(r.status) && can('student_admission.cancel') && (
                <button
                  className="btn-light btn-sm"
                  onClick={() => setAct({ kind: 'cancel', row: r })}
                >
                  Cancel
                </button>
              )}
            </>
          );
        }}
      />
      {act && (
        <AdmissionAction
          act={act}
          onClose={() => {
            setAct(null);
            window.dispatchEvent(new Event('res-refresh'));
          }}
        />
      )}
    </>
  );
}
export { FieldInput };
