import { useEffect, useMemo, useRef, useState } from 'react';
import { supportSession } from '../../lib/support';
import { authService } from '../../service/auth.service';
import { useNavigate } from 'react-router-dom';
import { Icon } from '../ui/Icon';
import { useAuth } from '../../lib/auth';
import { useTheme } from '../../lib/theme';
import { filterMenu } from '../../lib/permissions';
import { useToast } from '../ui/Toast';
import { errMsg } from '../ui/Common';

function useOutside(fn: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const h = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && fn();
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, [fn]);
  return ref;
}

// Module search (as in College ERP's header): jump to any menu item the user can access.
function ModuleSearch() {
  const { me } = useAuth();
  const nav = useNavigate();
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const ref = useOutside(() => setOpen(false));
  const res = useMemo(() => filterMenu(me?.menu || [], q), [me, q]);
  return (
    <div className="relative hidden md:block" ref={ref}>
      <Icon
        name="search"
        size={15}
        className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 opacity-60"
      />
      <input
        aria-label="Search modules"
        className="h-9 w-64 rounded border-0 bg-black/5 pl-9 pr-3 text-[13px] placeholder:opacity-60 focus:outline-none focus:ring-1 focus:ring-primary/50"
        placeholder="Search modules…"
        value={q}
        onChange={(e) => {
          setQ(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
      />
      {open && q && (
        <div className="absolute left-0 top-11 z-50 max-h-72 w-72 overflow-y-auto rounded bg-card py-1 text-ink shadow-pop">
          {res.length === 0 && <div className="px-3 py-2 text-muted">No matching module</div>}
          {res.map((g) => (
            <div key={g.code}>
              <div className="px-3 pt-2 text-[11px] font-semibold uppercase text-muted">
                {g.name}
              </div>
              {g.modules.map((m) => (
                <button
                  key={m.code}
                  className="flex w-full items-center gap-2 px-3 py-1.5 text-left hover:bg-page"
                  onClick={() => {
                    nav(m.route);
                    setQ('');
                    setOpen(false);
                  }}
                >
                  <Icon name="circle" size={10} />
                  {m.name}
                </button>
              ))}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
function OrgSwitcher() {
  const { organizations, activeOrganizationId, switchOrganization } = useAuth();
  const { toast } = useToast();
  const nav = useNavigate();
  const [open, setOpen] = useState(false);
  const ref = useOutside(() => setOpen(false));
  const cur = organizations.find((o) => o.organizationId === activeOrganizationId);
  // A System Admin inside a hostel stays the System Admin: no switching to other organizations from here.
  if (supportSession.get())
    return (
      <div className="flex items-center gap-2 px-2 py-1.5">
        <Icon name="building" size={16} />
        <span className="hidden max-w-[12rem] truncate font-medium sm:block">
          {cur?.name || 'Organization'}
        </span>
      </div>
    );
  return (
    <div className="relative" ref={ref}>
      <button
        className="flex items-center gap-2 rounded px-2 py-1.5 hover:bg-black/5"
        onClick={() => setOpen(!open)}
        aria-haspopup="listbox"
        aria-expanded={open}
      >
        <Icon name="building" size={16} />
        <span className="hidden max-w-[10rem] truncate font-medium sm:block">
          {cur?.name || 'Organization'}
        </span>
        <Icon name="chevron-down" size={13} />
      </button>
      {open && (
        <div
          className="absolute right-0 top-11 z-50 w-64 rounded bg-card py-1 text-ink shadow-pop"
          role="listbox"
        >
          <div className="px-3 py-1 text-[11px] font-semibold uppercase text-muted">
            Switch organization
          </div>
          {organizations.map((o) => (
            <button
              key={o.organizationId}
              role="option"
              aria-selected={o.organizationId === activeOrganizationId}
              className="flex w-full items-center justify-between px-3 py-2 text-left hover:bg-page"
              onClick={async () => {
                setOpen(false);
                if (o.organizationId === activeOrganizationId) return;
                try {
                  await switchOrganization(o.organizationId);
                  nav('/');
                } catch (e) {
                  toast('error', errMsg(e));
                }
              }}
            >
              <span className="truncate">{o.name}</span>
              {o.organizationId === activeOrganizationId && (
                <Icon name="check" size={14} className="text-primary" />
              )}
            </button>
          ))}
          <button
            className="flex w-full items-center gap-2 border-t border-line px-3 py-2 text-left text-primary hover:bg-page"
            onClick={() => {
              setOpen(false);
              nav('/organizations/new');
            }}
          >
            <Icon name="plus" size={14} />
            New organization
          </button>
        </div>
      )}
    </div>
  );
}
export function Topbar({
  onMobileMenu,
  onCustomizer,
}: {
  onMobileMenu: () => void;
  onCustomizer: () => void;
}) {
  const { logout } = useAuth();
  const { theme, set } = useTheme();
  const nav = useNavigate();
  const [open, setOpen] = useState(false);
  const ref = useOutside(() => setOpen(false));
  const support = supportSession.get();
  const exitToPlatform = () => {
    authService.clearSession();
    supportSession.set(null);
    window.location.assign('/platform');
  };
  return (
    <header
      className="fixed inset-x-0 top-0 z-[999] flex h-header items-center gap-2 border-b border-line px-3 shadow-card lg:left-[var(--sidebar-w)]"
      style={{ background: 'rgb(var(--topbar-bg))', color: 'rgb(var(--topbar-ink))' }}
    >
      <button
        className="rounded p-2 hover:bg-black/5 lg:hidden"
        onClick={onMobileMenu}
        aria-label="Open menu"
      >
        <Icon name="menu" />
      </button>
      <button
        className="hidden rounded p-2 hover:bg-black/5 lg:block"
        aria-label="Toggle sidebar size"
        onClick={() => set('sidebarSize', theme.sidebarSize === 'sm' ? 'lg' : 'sm')}
      >
        <Icon name="menu" />
      </button>
      <ModuleSearch />
      <div className="ml-auto flex items-center gap-1">
        <OrgSwitcher />
        <button
          className="rounded p-2 hover:bg-black/5"
          aria-label="Toggle dark mode"
          onClick={() => set('layoutMode', theme.layoutMode === 'dark' ? 'light' : 'dark')}
        >
          <Icon name={theme.layoutMode === 'dark' ? 'sun' : 'moon'} />
        </button>
        <button
          className="rounded p-2 hover:bg-black/5"
          aria-label="Open theme customizer"
          onClick={onCustomizer}
        >
          <Icon name="palette" />
        </button>
        <div className="relative" ref={ref}>
          <button
            className="ml-1 grid h-9 w-9 place-items-center rounded-full bg-primary/15 font-semibold text-primary"
            aria-label="Account menu"
            onClick={() => setOpen(!open)}
          >
            <Icon name={support ? 'shield' : 'users'} size={16} />
          </button>
          {open && support && (
            <div className="absolute right-0 top-11 z-50 w-56 rounded bg-card py-1 text-ink shadow-pop">
              <div className="border-b border-line px-3 py-2">
                <p className="font-semibold text-heading">System Admin</p>
                <p className="text-xs text-muted">Signed in as the platform administrator</p>
              </div>
              <button
                className="flex w-full items-center gap-2 px-3 py-2 text-danger hover:bg-page"
                onClick={exitToPlatform}
              >
                <Icon name="logout" size={15} />
                Exit to platform
              </button>
            </div>
          )}
          {open && !support && (
            <div className="absolute right-0 top-11 z-50 w-48 rounded bg-card py-1 text-ink shadow-pop">
              <button
                className="flex w-full items-center gap-2 px-3 py-2 hover:bg-page"
                onClick={() => {
                  setOpen(false);
                  nav('/account');
                }}
              >
                <Icon name="lock" size={15} />
                Sessions & security
              </button>
              <button
                className="flex w-full items-center gap-2 px-3 py-2 text-danger hover:bg-page"
                onClick={() => void logout()}
              >
                <Icon name="logout" size={15} />
                Logout
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
