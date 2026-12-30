import { useEffect, useState } from 'react';
import { sessionStore } from '../../lib/api';
import { supportSession } from '../../lib/support';

/** Shown for the whole time a Super Admin is inside an organization. */
export function SupportBanner() {
  const [info] = useState(supportSession.get());
  const [, tick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), 30_000);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    if (info) document.documentElement.setAttribute('data-support', '1');
    return () => document.documentElement.removeAttribute('data-support');
  }, [info]);
  if (!info) return null;
  const mins = Math.max(0, Math.round((new Date(info.expiresAt).getTime() - Date.now()) / 60000));
  const exit = () => {
    sessionStore.set(null);
    supportSession.set(null);
    window.location.assign('/platform/hostels');
  };
  return (
    <div
      role="status"
      className="fixed inset-x-0 top-0 z-[1000] flex h-8 items-center justify-center gap-3 bg-danger px-3 text-xs font-medium text-white"
    >
      <span>
        Support session — you are inside <b>{info.organization}</b> as its owner ·{' '}
        {mins > 0 ? `${mins} min left` : 'expired'}. Every action is audited.
      </span>
      <button className="rounded bg-white/20 px-2 py-0.5 hover:bg-white/30" onClick={exit}>
        Exit to platform
      </button>
    </div>
  );
}
