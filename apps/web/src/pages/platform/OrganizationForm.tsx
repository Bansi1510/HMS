import { useEffect, useState } from 'react';
import { Modal } from '../../components/ui/Modal';
import { Spinner, Field, errMsg } from '../../components/ui/Common';
import { useToast } from '../../components/ui/Toast';
import { useAppDispatch } from '../../store/hooks';
import {
  createPlatformOrganization,
  fetchPlatformOrganization,
  updatePlatformOrganization,
} from '../../slices/platformOrganization/thunk';

type Props = {
  /** Organization id to edit; omit to create a new one. */
  editId?: string | null;
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
};

const EMPTY = {
  name: '',
  email: '',
  phone: '',
  address: '',
  city: '',
  state: '',
  pincode: '',
  ownerName: '',
  ownerMobile: '',
  ownerEmail: '',
};

/** Organization master: create (with its owner) or edit the profile. Owner credentials are shown once after creating. */
export function OrganizationForm({ editId, open, onClose, onSaved }: Props) {
  const dispatch = useAppDispatch();
  const { toast } = useToast();
  const [f, setF] = useState(EMPTY);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const [creds, setCreds] = useState<{
    username: string;
    temporaryPassword: string;
    org: string;
    mobile: string;
  } | null>(null);
  const set = (k: keyof typeof EMPTY) => (e: { target: { value: string } }) =>
    setF((s) => ({ ...s, [k]: e.target.value }));

  useEffect(() => {
    if (!open) return;
    setF(EMPTY);
    if (!editId) return;
    setLoading(true);
    // the form is prefilled from the organization's profile (read only here; saving goes through the thunk)
    dispatch(fetchPlatformOrganization(editId))
      .unwrap()
      .then((o: any) =>
        setF({
          ...EMPTY,
          name: o.name || '',
          email: o.email || '',
          phone: o.phone || '',
          address: o.address || '',
          city: o.city || '',
          state: o.state || '',
          pincode: o.pincode || '',
        }),
      )
      .catch((e) => toast('error', errMsg(e)))
      .finally(() => setLoading(false));
  }, [open, editId]); // eslint-disable-line react-hooks/exhaustive-deps

  const valid =
    f.name.trim().length > 1 && (editId || (f.ownerName.trim() && f.ownerMobile.trim()));
  const profile = () => ({
    name: f.name.trim(),
    email: f.email.trim(),
    phone: f.phone.trim(),
    address: f.address.trim(),
    city: f.city.trim(),
    state: f.state.trim(),
    pincode: f.pincode.trim(),
  });
  const save = () => {
    setBusy(true);
    const run = editId
      ? dispatch(updatePlatformOrganization({ id: editId, body: profile() })).unwrap()
      : dispatch(
          createPlatformOrganization({
            ...profile(),
            owner: {
              name: f.ownerName.trim(),
              mobile: f.ownerMobile.trim(),
              email: f.ownerEmail.trim(),
            },
          }),
        ).unwrap();
    run
      .then((r: any) => {
        onSaved();
        if (editId) {
          toast('success', 'Organization updated');
          onClose();
        } else if (r.credentials) {
          setCreds({ ...r.credentials, org: r.organization.name, mobile: r.owner.mobile });
        } else {
          toast('success', 'Organization created (its owner already has an account)');
          onClose();
        }
      })
      .catch((e) => toast('error', errMsg(e)))
      .finally(() => setBusy(false));
  };

  if (creds)
    return (
      <Modal
        open
        title="Organization created"
        onClose={() => {
          setCreds(null);
          onClose();
        }}
        footer={
          <button
            className="btn-primary"
            onClick={() => {
              setCreds(null);
              onClose();
            }}
          >
            Done
          </button>
        }
      >
        <p className="text-sm text-muted">
          <b className="text-heading">{creds.org}</b> is ready. Share these sign-in details with the
          owner ({creds.mobile}). The password is shown only once and must be changed at first
          sign-in.
        </p>
        <div className="mt-3 space-y-2 rounded border border-line bg-page p-3 text-sm">
          <div>
            Username: <b className="font-mono">{creds.username}</b>
          </div>
          <div>
            Temporary password: <b className="font-mono">{creds.temporaryPassword}</b>
          </div>
        </div>
        <button
          className="btn-light btn-sm mt-3"
          onClick={() =>
            void navigator.clipboard
              ?.writeText(`Username: ${creds.username}\nPassword: ${creds.temporaryPassword}`)
              .then(() => toast('success', 'Copied'))
          }
        >
          Copy details
        </button>
      </Modal>
    );

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editId ? 'Edit organization' : 'Add new organization'}
      footer={
        <>
          <button className="btn-light" onClick={onClose}>
            Cancel
          </button>
          <button className="btn-primary" disabled={!valid || busy || loading} onClick={save}>
            {busy ? <Spinner /> : editId ? 'Save changes' : 'Create organization'}
          </button>
        </>
      }
    >
      {loading ? (
        <div className="p-6 text-center text-sm text-muted">Loading…</div>
      ) : (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <Field label="Organization name" required>
                <input className="input" value={f.name} onChange={set('name')} maxLength={200} />
              </Field>
            </div>
            <Field label="Email">
              <input className="input" type="email" value={f.email} onChange={set('email')} />
            </Field>
            <Field label="Phone">
              <input className="input" value={f.phone} onChange={set('phone')} maxLength={20} />
            </Field>
            <div className="sm:col-span-2">
              <Field label="Address">
                <input className="input" value={f.address} onChange={set('address')} />
              </Field>
            </div>
            <Field label="City">
              <input className="input" value={f.city} onChange={set('city')} />
            </Field>
            <Field label="State">
              <input className="input" value={f.state} onChange={set('state')} />
            </Field>
            <Field label="Pincode">
              <input className="input" value={f.pincode} onChange={set('pincode')} maxLength={10} />
            </Field>
          </div>
          {!editId && (
            <div className="rounded border border-line p-3">
              <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">
                Owner account
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Owner name" required>
                  <input className="input" value={f.ownerName} onChange={set('ownerName')} />
                </Field>
                <Field label="Owner mobile (with country code)" required>
                  <input
                    className="input"
                    placeholder="+919876543210"
                    value={f.ownerMobile}
                    onChange={set('ownerMobile')}
                  />
                </Field>
                <div className="sm:col-span-2">
                  <Field label="Owner email">
                    <input
                      className="input"
                      type="email"
                      value={f.ownerEmail}
                      onChange={set('ownerEmail')}
                    />
                  </Field>
                </div>
              </div>
              <p className="mt-2 text-xs text-muted">
                The organization starts on the free trial with the default roles and a main branch.
                A username and one-time password are generated for the owner.
              </p>
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}
