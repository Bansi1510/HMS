import { ReactNode, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { papi } from '../../lib/platformApi';
import { sessionStore } from '../../lib/api';
import { supportSession } from '../../lib/support';
import { usePlatform } from './PlatformApp';
import { useToast } from '../../components/ui/Toast';
import { Modal } from '../../components/ui/Modal';
import { Field, Spinner, errMsg } from '../../components/ui/Common';

/** "Open" button for Super Admins: asks for a reason, opens the organization as its owner in a time-boxed, audited support session. */
export function EnterOrganization({
  id,
  name,
  children = 'Open',
}: {
  id: string;
  name: string;
  children?: ReactNode;
}) {
  const { admin } = usePlatform();
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const go = useMutation({
    mutationFn: () => papi<any>(`/organizations/${id}/enter`, { body: { reason } }),
    onSuccess: (d) => {
      sessionStore.set({ accessToken: d.accessToken, refreshToken: d.refreshToken });
      supportSession.set({ organization: d.organization.name, expiresAt: d.expiresAt });
      window.location.assign('/');
    },
    onError: (e) => toast('error', errMsg(e)),
  });
  if (admin.role !== 'super_admin') return null;
  return (
    <>
      <button className="btn-soft btn-sm" onClick={() => setOpen(true)}>
        {children}
      </button>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={`Open ${name}`}
        footer={
          <>
            <button className="btn-light" onClick={() => setOpen(false)}>
              Cancel
            </button>
            <button
              className="btn-primary"
              disabled={go.isPending || reason.trim().length < 5}
              onClick={() => go.mutate()}
            >
              {go.isPending ? <Spinner /> : 'Open as owner'}
            </button>
          </>
        }
      >
        <p className="mb-3 text-sm text-muted">
          You will see and work in this hostel exactly as its owner does. The session lasts 2 hours,
          is recorded in the platform audit log with your reason, and every change you make is
          stamped with your admin account.
        </p>
        <Field label="Reason" required>
          <input
            className="input"
            autoFocus
            value={reason}
            maxLength={300}
            onChange={(e) => setReason(e.target.value)}
            placeholder="e.g. Customer asked us to fix room setup"
          />
        </Field>
      </Modal>
    </>
  );
}
