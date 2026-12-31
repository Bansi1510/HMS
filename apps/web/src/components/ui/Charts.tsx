import { ReactNode } from 'react';

export const COLORS = {
  success: '#10b981',
  info: '#3b82f6',
  warning: '#f59e0b',
  danger: '#ef4444',
  muted: '#cfd4de',
  primary: '#405189',
};

export function Donut({
  parts,
  center,
  sub,
}: {
  parts: { label: string; value: number; color: string }[];
  center: string;
  sub: string;
}) {
  const total = parts.reduce((a, p) => a + p.value, 0);
  const R = 52;
  const L = 2 * Math.PI * R;
  let off = 0;
  return (
    <div className="flex flex-wrap items-center gap-6">
      <svg
        viewBox="0 0 140 140"
        className="h-40 w-40 shrink-0"
        role="img"
        aria-label={`${center} ${sub}`}
      >
        <circle cx="70" cy="70" r={R} fill="none" stroke="#eef0f4" strokeWidth="16" />
        {total > 0 &&
          parts.map((p) => {
            const len = (p.value / total) * L;
            const el = (
              <circle
                key={p.label}
                cx="70"
                cy="70"
                r={R}
                fill="none"
                stroke={p.color}
                strokeWidth="16"
                strokeDasharray={`${len} ${L - len}`}
                strokeDashoffset={-off}
                transform="rotate(-90 70 70)"
              />
            );
            off += len;
            return el;
          })}
        <text x="70" y="68" textAnchor="middle" className="fill-heading text-[22px] font-semibold">
          {center}
        </text>
        <text x="70" y="86" textAnchor="middle" className="fill-muted text-[9px]">
          {sub}
        </text>
      </svg>
      <ul className="space-y-1.5">
        {parts.map((p) => (
          <li key={p.label} className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 rounded-full" style={{ background: p.color }} />
            <span className="capitalize">{p.label}</span>
            <b className="ml-auto pl-4">{p.value}</b>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Grouped bars: one or two series per label. */
export function Bars({
  data,
  series,
}: {
  data: { label: string; a: number; b?: number }[];
  series: [string, string?];
}) {
  const max = Math.max(1, ...data.flatMap((d) => [d.a, d.b ?? 0]));
  const H = 120;
  const W = 300;
  const g = W / data.length;
  const two = series.length === 2;
  return (
    <div>
      <svg
        viewBox={`0 0 ${W} ${H + 22}`}
        className="mx-auto max-h-56 w-full"
        role="img"
        aria-label={series.join(' and ')}
      >
        <defs>
          <linearGradient id="bar-a" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#34d399" />
            <stop offset="100%" stopColor="#059669" />
          </linearGradient>
          <linearGradient id="bar-b" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#fbbf24" />
            <stop offset="100%" stopColor="#f97316" />
          </linearGradient>
        </defs>
        {[0, 0.5, 1].map((t) => (
          <line key={t} x1="0" x2={W} y1={H - t * H} y2={H - t * H} stroke="#eef0f4" />
        ))}
        {data.map((d, i) => (
          <g key={d.label}>
            <rect
              x={i * g + g * (two ? 0.14 : 0.25)}
              width={g * (two ? 0.3 : 0.5)}
              y={H - (d.a / max) * H}
              height={(d.a / max) * H}
              rx="3"
              fill="url(#bar-a)"
            >
              <title>{`${d.label}: ${d.a} ${series[0]}`}</title>
            </rect>
            {two && (
              <rect
                x={i * g + g * 0.48}
                width={g * 0.3}
                y={H - ((d.b ?? 0) / max) * H}
                height={((d.b ?? 0) / max) * H}
                rx="3"
                fill="url(#bar-b)"
              >
                <title>{`${d.label}: ${d.b} ${series[1]}`}</title>
              </rect>
            )}
            <text
              x={i * g + g / 2}
              y={H + 14}
              textAnchor="middle"
              className="fill-muted text-[8px]"
            >
              {d.label.split(' ')[0]}
            </text>
          </g>
        ))}
      </svg>
      <div className="mt-2 flex gap-4 text-xs text-muted">
        <span className="flex items-center gap-1">
          <i className="h-2 w-2 rounded-sm" style={{ background: '#10b981' }} />
          {series[0]}
        </span>
        {two && (
          <span className="flex items-center gap-1">
            <i className="h-2 w-2 rounded-sm" style={{ background: '#f97316' }} />
            {series[1]}
          </span>
        )}
      </div>
    </div>
  );
}

/** Area/line trend with end-point label. */
export function Trend({
  data,
  color = COLORS.primary,
  format = (n: number) => String(n),
}: {
  data: { label: string; v: number }[];
  color?: string;
  format?: (n: number) => string;
}) {
  const W = 300;
  const H = 110;
  const max = Math.max(1, ...data.map((d) => d.v));
  const step = data.length > 1 ? W / (data.length - 1) : W;
  const pts = data.map((d, i) => [i * step, H - (d.v / max) * (H - 8) - 2] as const);
  const line = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  return (
    <svg viewBox={`0 0 ${W} ${H + 20}`} className="w-full" role="img" aria-label="Trend">
      <path d={`${line} L${W},${H} L0,${H} Z`} fill={color} opacity="0.12" />
      <path d={line} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" />
      {pts.map(([x, y], i) => (
        <circle key={i} cx={x} cy={y} r="3" fill={color}>
          <title>{`${data[i].label}: ${format(data[i].v)}`}</title>
        </circle>
      ))}
      {data.map((d, i) => (
        <text
          key={d.label}
          x={i * step}
          y={H + 14}
          textAnchor={i === 0 ? 'start' : i === data.length - 1 ? 'end' : 'middle'}
          className="fill-muted text-[8px]"
        >
          {d.label.split(' ')[0]}
        </text>
      ))}
    </svg>
  );
}

export const Meter = ({ pct, color }: { pct: number; color: string }) => (
  <div
    className="h-2 overflow-hidden rounded-full bg-page"
    role="progressbar"
    aria-valuenow={Math.round(pct)}
    aria-valuemin={0}
    aria-valuemax={100}
  >
    <div
      className="h-full rounded-full transition-all"
      style={{
        width: `${Math.min(100, pct)}%`,
        background: `linear-gradient(90deg,${color}99,${color})`,
      }}
    />
  </div>
);
export const pctTone = (p: number) =>
  p >= 90 ? COLORS.danger : p >= 70 ? COLORS.warning : COLORS.success;

export function Kpi({
  label,
  value,
  sub,
  icon,
  tone,
  children,
}: {
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  icon: ReactNode;
  tone: string;
  children?: ReactNode;
}) {
  return (
    <div className="card flex items-center gap-4 p-5">
      <div className={`grid h-12 w-12 shrink-0 place-items-center rounded ${tone}`}>{icon}</div>
      <div className="min-w-0">
        <p className="truncate text-xs font-medium uppercase tracking-wide text-muted">{label}</p>
        <p className="text-2xl font-semibold text-heading">{value}</p>
        {sub && <p className="truncate text-xs text-muted">{sub}</p>}
        {children}
      </div>
    </div>
  );
}
export const Card = ({
  title,
  children,
  right,
  className = '',
  accent,
}: {
  accent?: string;
  title: string;
  children: ReactNode;
  right?: ReactNode;
  className?: string;
}) => (
  <section
    className={`card overflow-hidden ${className}`}
    style={accent ? { borderTop: `3px solid ${accent}` } : undefined}
  >
    <header className="flex items-center justify-between border-b border-line px-5 py-3">
      <h5 className="flex items-center gap-2 text-sm font-semibold">
        {accent && <i className="h-2.5 w-2.5 rounded-full" style={{ background: accent }} />}
        {title}
      </h5>
      {right}
    </header>
    <div className="p-5">{children}</div>
  </section>
);
