import type { ReactNode } from 'react';
import { Icon } from './Icon';

/** Hostel-themed loader: a building that draws itself inside a turning ring. Size follows the font (1em) unless overridden. */
export const Spinner = ({ className = '', size = 26 }: { className?: string; size?: number }) => (
  <svg
    className={`hms-spinner inline-block align-middle text-primary ${className}`}
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.9"
    strokeLinecap="round"
    strokeLinejoin="round"
    role="status"
    aria-label="Loading"
  >
    <circle cx="12" cy="12" r="10" opacity="0.18" />
    <circle className="hms-ring" cx="12" cy="12" r="10" strokeDasharray="15 48" />
    <g transform="translate(0 0.9) scale(0.86) translate(1.67 1.67)">
      <path
        className="hms-building"
        d="M8 18V7l4-2.5L16 7v11M6 18h12M10.5 18v-3h3v3M10.5 9.5h.01M13.5 9.5h.01M10.5 12.2h.01M13.5 12.2h.01"
      />
    </g>
  </svg>
);
export const Skeleton = ({ rows = 5 }: { rows?: number }) => (
  <div className="space-y-2 p-4" aria-busy="true">
    {Array.from({ length: rows }).map((_, i) => (
      <div key={i} className="h-6 animate-pulse rounded bg-line" />
    ))}
  </div>
);
export const Empty = ({
  title = 'Nothing here yet',
  hint,
  action,
}: {
  title?: string;
  hint?: string;
  action?: ReactNode;
}) => (
  <div className="flex flex-col items-center gap-2 p-10 text-center text-muted">
    <Icon name="list" size={32} />
    <div className="font-medium text-heading">{title}</div>
    {hint && <div>{hint}</div>}
    {action}
  </div>
);
export const ErrorState = ({ error, retry }: { error: unknown; retry?: () => void }) => (
  <div className="flex flex-col items-center gap-2 p-10 text-center">
    <Icon name="alert" size={32} className="text-danger" />
    <div className="font-medium text-heading">
      {(error as { status?: number } | null)?.status === 403
        ? 'You do not have access to this'
        : 'Something went wrong'}
    </div>
    <div className="text-muted">
      {errMsg(error) === 'Something went wrong' ? 'Please try again' : errMsg(error)}
    </div>
    {retry && (
      <button className="btn-light btn-sm" onClick={retry}>
        Retry
      </button>
    )}
  </div>
);
export function PageHeader({
  title,
  trail,
  actions,
}: {
  title: string;
  trail?: string[];
  actions?: ReactNode;
}) {
  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
      <h4 className="text-base uppercase tracking-wide">{title}</h4>
      <div className="flex items-center gap-3">
        {actions}
        <nav
          aria-label="Breadcrumb"
          className="hidden items-center gap-1.5 text-xs text-muted sm:flex"
        >
          {(trail || []).map((t, i) => (
            <span key={i} className="flex items-center gap-1.5">
              {t}
              <span>/</span>
            </span>
          ))}
          <span className="text-ink">{title}</span>
        </nav>
      </div>
    </div>
  );
}
export const Badge = ({
  tone = 'primary',
  children,
}: {
  tone?: 'primary' | 'success' | 'danger' | 'warning' | 'info' | 'muted';
  children: ReactNode;
}) => {
  const c = {
    primary: 'bg-primary/10 text-primary',
    success: 'bg-success/10 text-success',
    danger: 'bg-danger/10 text-danger',
    warning: 'bg-warning/15 text-warning',
    info: 'bg-info/10 text-info',
    muted: 'bg-line text-muted',
  };
  return <span className={`badge ${c[tone]}`}>{children}</span>;
};
export function Pagination({
  page,
  limit,
  total,
  onPage,
  onLimit,
}: {
  page: number;
  limit: number;
  total: number;
  onPage: (p: number) => void;
  /** When given, the page-size buttons (10 / 25 / 50 / 100) are shown. */
  onLimit?: (n: number) => void;
}) {
  const pages = Math.max(1, Math.ceil(total / limit));
  const around = [...new Set([1, page - 1, page, page + 1, pages])]
    .filter((p) => p >= 1 && p <= pages)
    .sort((a, b) => a - b);
  const dot =
    'grid h-8 min-w-[2rem] place-items-center rounded-full px-2 text-xs font-medium transition';
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-4 py-3 text-xs text-muted">
      <div className="flex items-center gap-1">
        {onLimit ? (
          [10, 25, 50, 100].map((n) => (
            <button
              key={n}
              className={`${dot} ${limit === n ? 'bg-primary text-white' : 'hover:bg-page'}`}
              onClick={() => {
                onLimit(n);
                onPage(1);
              }}
            >
              {n}
            </button>
          ))
        ) : (
          <span>
            {total === 0
              ? '0 records'
              : `${(page - 1) * limit + 1}–${Math.min(page * limit, total)} of ${total}`}
          </span>
        )}
      </div>
      <div className="flex items-center gap-3">
        <span>
          Page {page} of {pages} ({total} {total === 1 ? 'item' : 'items'})
        </span>
        <div className="flex items-center gap-1">
          <button
            className={`${dot} hover:bg-page disabled:opacity-40`}
            disabled={page <= 1}
            onClick={() => onPage(page - 1)}
            aria-label="Previous page"
          >
            <Icon name="chevron-left" size={14} />
          </button>
          {around.map((p, k) => (
            <span key={p} className="flex items-center gap-1">
              {k > 0 && p - around[k - 1] > 1 && <span>…</span>}
              <button
                className={`${dot} ${p === page ? 'bg-primary text-white' : 'hover:bg-page'}`}
                onClick={() => onPage(p)}
              >
                {p}
              </button>
            </span>
          ))}
          <button
            className={`${dot} hover:bg-page disabled:opacity-40`}
            disabled={page >= pages}
            onClick={() => onPage(page + 1)}
            aria-label="Next page"
          >
            <Icon name="chevron-right" size={14} />
          </button>
        </div>
      </div>
    </div>
  );
}
export const Field = ({
  label,
  error,
  children,
  required,
}: {
  label: string;
  error?: string;
  children: ReactNode;
  required?: boolean;
}) => (
  <div className="mb-3">
    <label className="label">
      {label}
      {required && <span className="text-danger"> *</span>}
    </label>
    {children}
    {error && (
      <p className="mt-1 text-xs text-danger" role="alert">
        {error}
      </p>
    )}
  </div>
);
export const errMsg = (e: unknown) =>
  e instanceof Error
    ? e.message
    : typeof (e as { message?: unknown })?.message === 'string'
      ? (e as { message: string }).message
      : 'Something went wrong';
