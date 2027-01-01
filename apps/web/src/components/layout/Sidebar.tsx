import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { Icon } from '../ui/Icon';
import { useAuth } from '../../lib/auth';
import { useTheme } from '../../lib/theme';

// Dynamic sidebar: rendered purely from the permission-filtered menu tree returned by /rbac/me
// (group -> module), after the organization's Menu Order overrides. Nothing is hard-coded here.
export function Sidebar({
  mobileOpen,
  closeMobile,
}: {
  mobileOpen: boolean;
  closeMobile: () => void;
}) {
  const { me, organizations, activeOrganizationId } = useAuth();
  const { theme } = useTheme();
  const loc = useLocation();
  const nav = useNavigate();
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [fly, setFly] = useState<{ code: string; top: number; left: number } | null>(null);
  const flyTimer = useRef<number>();
  const showFly = (code: string, el: HTMLElement) => {
    window.clearTimeout(flyTimer.current);
    const r = el.getBoundingClientRect();
    setFly({ code, top: r.top, left: r.right + 6 });
  };
  const hideFly = () => {
    window.clearTimeout(flyTimer.current);
    flyTimer.current = window.setTimeout(() => setFly(null), 150);
  };
  const small = theme.sidebarSize === 'sm';
  const org = organizations.find((o) => o.organizationId === activeOrganizationId);
  const menu = me?.menu || [];

  // keep the group of the current route expanded
  useEffect(() => {
    const g = menu.find((x) => x.modules.some((m) => loc.pathname.startsWith(m.route)));
    if (g) setOpen((o) => ({ ...o, [g.code]: true }));
  }, [loc.pathname, me]); // eslint-disable-line react-hooks/exhaustive-deps

  const onGroup = (code: string, first?: string) => {
    if (small) return first ? nav(first) : undefined;
    setOpen((o) => ({ ...o, [code]: !o[code] }));
  };

  return (
    <>
      {mobileOpen && (
        <div className="fixed inset-0 z-[1000] bg-black/40 lg:hidden" onClick={closeMobile} />
      )}
      <aside
        aria-label="Main navigation"
        className={`fixed inset-y-0 left-0 z-[1001] flex w-[250px] flex-col border-r border-line text-side-ink transition-transform lg:w-[var(--sidebar-w)] lg:translate-x-0 ${mobileOpen ? 'translate-x-0' : '-translate-x-full'}`}
        style={{
          background: 'var(--side-gradient) , rgb(var(--side-bg))',
          backgroundBlendMode: 'normal',
        }}
      >
        <div className="flex h-header shrink-0 items-center gap-2 px-4">
          <div className="grid h-8 w-8 shrink-0 place-items-center rounded bg-primary text-white">
            <Icon name="bed" size={18} />
          </div>
          {!small && (
            <div className="min-w-0">
              <div className="truncate text-sm font-semibold text-current">
                {org?.name || 'HMS'}
              </div>
              <div className="text-[10px] uppercase tracking-wider opacity-60">Hostel ERP</div>
            </div>
          )}
        </div>
        <nav className="min-h-0 flex-1 overflow-y-auto px-2 pb-6">
          {!small && (
            <div className="px-3 pb-1 pt-3 text-[11px] font-semibold uppercase tracking-wider opacity-60">
              Menu
            </div>
          )}
          {!me ? (
            <div className="p-3 text-xs opacity-60">Loading…</div>
          ) : (
            menu.length === 0 && (
              <div className="p-3 text-xs opacity-70">No modules assigned to your role yet.</div>
            )
          )}
          <ul className="space-y-0.5">
            {menu.map((g) => {
              const isOpen = !!open[g.code] && !small;
              const active = g.modules.some((m) => loc.pathname.startsWith(m.route));
              const single = g.modules.length === 1; // a group with one module renders as a direct link
              if (single) {
                const m = g.modules[0];
                return (
                  <li key={g.code}>
                    <NavLink
                      to={m.route}
                      onClick={closeMobile}
                      title={m.name}
                      className={({ isActive }) => itemCls(isActive)}
                    >
                      <Icon name={g.icon} /> {!small && <span className="truncate">{m.name}</span>}
                    </NavLink>
                  </li>
                );
              }
              return (
                <li
                  key={g.code}
                  onMouseEnter={(e) => small && showFly(g.code, e.currentTarget)}
                  onMouseLeave={() => small && hideFly()}
                >
                  <button
                    onClick={() => onGroup(g.code, g.modules[0]?.route)}
                    title={g.name}
                    aria-expanded={isOpen}
                    className={itemCls(active && !isOpen)}
                  >
                    <Icon name={g.icon} />
                    {!small && (
                      <>
                        <span className="flex-1 truncate text-left">{g.name}</span>
                        <Icon
                          name="chevron-down"
                          size={14}
                          className={`transition ${isOpen ? 'rotate-180' : ''}`}
                        />
                      </>
                    )}
                  </button>
                  {isOpen && (
                    <ul className="mt-0.5 space-y-0.5 pb-1">
                      {g.modules.map((m) => (
                        <li key={m.code}>
                          <NavLink
                            to={m.route}
                            onClick={closeMobile}
                            className={({ isActive }) =>
                              `flex items-center gap-2 rounded py-1.5 pl-11 pr-3 text-[13px] transition hover:text-primary ${isActive ? 'font-medium text-primary' : ''}`
                            }
                            style={{ color: undefined }}
                          >
                            <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-current opacity-50" />{' '}
                            <span className="truncate">{m.name}</span>
                          </NavLink>
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              );
            })}
          </ul>
        </nav>
      </aside>
      {small &&
        fly &&
        (() => {
          const g = menu.find((x) => x.code === fly.code);
          if (!g) return null;
          const maxTop = window.innerHeight - (g.modules.length * 36 + 76);
          return createPortal(
            <div
              onMouseEnter={() => window.clearTimeout(flyTimer.current)}
              onMouseLeave={hideFly}
              className="fixed z-[1100] pl-2"
              style={{ top: Math.max(8, Math.min(fly.top - 6, maxTop)), left: fly.left - 6 }}
            >
              <div
                className="relative w-60 rounded-lg border border-line bg-card p-2 text-[13px] text-ink"
                style={{ boxShadow: '0 12px 32px rgb(15 23 42 / 0.2)' }}
              >
                <span className="absolute -left-1.5 top-4 h-3 w-3 rotate-45 border-b border-l border-line bg-card" />
                <div className="mb-1 flex items-center gap-2 border-b border-line px-2 pb-2 pt-1">
                  <span className="grid h-7 w-7 place-items-center rounded-md bg-primary/10 text-primary">
                    <Icon name={g.icon} size={15} />
                  </span>
                  <span className="text-[13px] font-semibold text-heading">{g.name}</span>
                </div>
                <div className="max-h-[60vh] space-y-0.5 overflow-y-auto pt-1">
                  {g.modules.map((m) => (
                    <NavLink
                      key={m.code}
                      to={m.route}
                      onClick={() => {
                        setFly(null);
                        closeMobile();
                      }}
                      className={({ isActive }) =>
                        `flex items-center gap-2.5 rounded-md px-2.5 py-2 transition hover:bg-primary/10 hover:text-primary ${isActive ? 'bg-primary/10 font-semibold text-primary' : ''}`
                      }
                    >
                      <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-current opacity-60" />
                      <span className="truncate">{m.name}</span>
                    </NavLink>
                  ))}
                </div>
              </div>
            </div>,
            document.body,
          );
        })()}
    </>
  );
}
const itemCls = (active: boolean) =>
  `flex w-full items-center gap-3 rounded px-3 py-2.5 text-[13.5px] font-medium transition hover:bg-primary/10 hover:text-primary ${active ? 'bg-primary/10 text-primary' : ''}`;
