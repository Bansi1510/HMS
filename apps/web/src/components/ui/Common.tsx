import type { ReactNode } from 'react';
import { Icon } from './Icon';
import { ApiError } from '../../lib/api';

export const Spinner = ({ className = '' }: { className?: string }) => (
  <span
    className={`inline-block h-4 w-4 animate-spin rounded-full border-2 border-primary border-t-transparent ${className}`}
    role="status"
    aria-label="Loading"
  />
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
      {error instanceof ApiError && error.status === 403
        ? 'You do not have access to this'
        : 'Something went wrong'}
    </div>
    <div className="text-muted">{error instanceof Error ? error.message : 'Please try again'}</div>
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
}: {
  page: number;
  limit: number;
  total: number;
  onPage: (p: number) => void;
}) {
  const pages = Math.max(1, Math.ceil(total / limit));
  return (
    <div className="flex items-center justify-between border-t border-line px-3 py-2 text-xs text-muted">
      <span>
        {total === 0
          ? '0 records'
          : `${(page - 1) * limit + 1}–${Math.min(page * limit, total)} of ${total}`}
      </span>
      <div className="flex items-center gap-1">
        <button
          className="btn-light btn-sm"
          disabled={page <= 1}
          onClick={() => onPage(page - 1)}
          aria-label="Previous page"
        >
          <Icon name="chevron-left" size={14} />
        </button>
        <span className="px-2">
          Page {page} / {pages}
        </span>
        <button
          className="btn-light btn-sm"
          disabled={page >= pages}
          onClick={() => onPage(page + 1)}
          aria-label="Next page"
        >
          <Icon name="chevron-right" size={14} />
        </button>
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
export const errMsg = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong');
