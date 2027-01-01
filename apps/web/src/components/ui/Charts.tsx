import { ReactNode, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Icon } from './Icon';
import ReactApexChart from 'react-apexcharts';
import type { ApexOptions } from 'apexcharts';

export const COLORS = {
  success: '#10b981',
  info: '#3b82f6',
  warning: '#f59e0b',
  danger: '#ef4444',
  muted: '#cfd4de',
  primary: '#405189',
};

/** Follows the app's light/dark switch so chart text and grid lines stay readable. */
function useDark() {
  const read = () => document.documentElement.getAttribute('data-layout-mode') === 'dark';
  const [dark, setDark] = useState(read);
  useEffect(() => {
    const o = new MutationObserver(() => setDark(read()));
    o.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-layout-mode'],
    });
    return () => o.disconnect();
  }, []);
  return dark;
}

function base(dark: boolean): ApexOptions {
  const text = dark ? '#9aa4b1' : '#6b7280';
  return {
    chart: {
      fontFamily: 'inherit',
      toolbar: { show: false },
      background: 'transparent',
      animations: { enabled: true, speed: 600, dynamicAnimation: { speed: 400 } },
    },
    theme: { mode: dark ? 'dark' : 'light' },
    grid: {
      borderColor: dark ? '#323840' : '#eef0f4',
      strokeDashArray: 4,
      padding: { left: 4, right: 8 },
    },
    dataLabels: { enabled: false },
    legend: {
      position: 'bottom',
      fontSize: '12px',
      labels: { colors: text },
      markers: { size: 5, shape: 'circle' },
      itemMargin: { horizontal: 10 },
    },
    xaxis: {
      labels: { style: { colors: text, fontSize: '11px' } },
      axisBorder: { show: false },
      axisTicks: { show: false },
    },
    tooltip: { theme: dark ? 'dark' : 'light' },
  };
}
const short = (n: number) =>
  new Intl.NumberFormat('en-IN', { notation: 'compact', maximumFractionDigits: 1 }).format(n);

export function Donut({
  parts,
  center,
  sub,
}: {
  parts: { label: string; value: number; color: string }[];
  center: string;
  sub: string;
}) {
  const dark = useDark();
  const total = parts.reduce((a, p) => a + p.value, 0);
  const opts: ApexOptions = {
    ...base(dark),
    labels: total > 0 ? parts.map((p) => p.label) : ['none'],
    colors: total > 0 ? parts.map((p) => p.color) : [dark ? '#323840' : '#eef0f4'],
    stroke: { width: 3, colors: [dark ? '#212529' : '#ffffff'] },
    legend: { show: false },
    tooltip: { enabled: total > 0, theme: dark ? 'dark' : 'light' },
    plotOptions: {
      pie: {
        expandOnClick: false,
        donut: {
          size: '74%',
          labels: {
            show: true,
            name: {
              show: true,
              fontSize: '12px',
              color: dark ? '#9aa4b1' : '#6b7280',
              offsetY: 18,
            },
            value: {
              show: true,
              fontSize: '24px',
              fontWeight: 600,
              color: dark ? '#e5e7eb' : '#1f2937',
              offsetY: -16,
              formatter: () => center,
            },
            total: { show: true, showAlways: true, label: sub, formatter: () => center },
          },
        },
      },
    },
  };
  return (
    <div className="flex flex-wrap items-center gap-4">
      <div className="mx-auto w-44 shrink-0">
        <ReactApexChart
          type="donut"
          height={176}
          width={176}
          options={opts}
          series={total > 0 ? parts.map((p) => p.value) : [1]}
        />
      </div>
      <ul className="min-w-[130px] flex-1 space-y-1.5">
        {parts.map((p) => (
          <li key={p.label} className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 rounded-full" style={{ background: p.color }} />
            <span className="capitalize">{p.label}</span>
            <b className="ml-auto pl-4">{p.value}</b>
            {total > 0 && (
              <span className="w-10 text-right text-xs text-muted">
                {Math.round((p.value / total) * 100)}%
              </span>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Grouped columns: one or two series per label. */
export function Bars({
  data,
  series,
}: {
  data: { label: string; a: number; b?: number }[];
  series: [string, string?];
}) {
  const dark = useDark();
  const two = series.length === 2 && !!series[1];
  const big = data.some((d) => d.a > 9999 || (d.b ?? 0) > 9999);
  const fmt = (v: number) => (big ? '₹' + short(v) : String(Math.round(v)));
  const b = base(dark);
  const opts: ApexOptions = {
    ...b,
    colors: ['#10b981', '#f59e0b'],
    plotOptions: {
      bar: { columnWidth: two ? '55%' : '38%', borderRadius: 5, borderRadiusApplication: 'end' },
    },
    stroke: { show: true, width: 2, colors: ['transparent'] },
    fill: {
      type: 'gradient',
      gradient: {
        shade: 'light',
        type: 'vertical',
        opacityFrom: 1,
        opacityTo: 0.75,
        stops: [0, 100],
      },
    },
    xaxis: { ...b.xaxis, categories: data.map((d) => d.label.split(' ')[0]) },
    yaxis: {
      labels: {
        style: { colors: dark ? '#9aa4b1' : '#6b7280', fontSize: '11px' },
        formatter: fmt,
      },
    },
    tooltip: { theme: dark ? 'dark' : 'light', y: { formatter: (v: number) => fmt(v) } },
  };
  const s = [{ name: series[0], data: data.map((d) => d.a) }];
  if (two) s.push({ name: series[1] as string, data: data.map((d) => d.b ?? 0) });
  return <ReactApexChart type="bar" height={240} options={opts} series={s} />;
}

/** Smooth gradient area trend. */
export function Trend({
  data,
  color = COLORS.primary,
  format = (n: number) => String(n),
}: {
  data: { label: string; v: number }[];
  color?: string;
  format?: (n: number) => string;
}) {
  const dark = useDark();
  const b = base(dark);
  const opts: ApexOptions = {
    ...b,
    colors: [color],
    stroke: { curve: 'monotoneCubic', width: 3 },
    fill: {
      type: 'gradient',
      gradient: { shadeIntensity: 1, opacityFrom: 0.4, opacityTo: 0.02, stops: [0, 95] },
    },
    markers: { size: 4, strokeWidth: 2, hover: { size: 6 } },
    xaxis: { ...b.xaxis, categories: data.map((d) => d.label.split(' ')[0]) },
    yaxis: {
      labels: {
        style: { colors: dark ? '#9aa4b1' : '#6b7280', fontSize: '11px' },
        formatter: (v: number) => short(v),
      },
    },
    legend: { show: false },
    tooltip: { theme: dark ? 'dark' : 'light', y: { formatter: (v: number) => format(v) } },
  };
  return (
    <ReactApexChart
      type="area"
      height={220}
      options={opts}
      series={[{ name: 'Value', data: data.map((d) => d.v) }]}
    />
  );
}

/** Horizontal bars, one colour per row, value labels at the bar end. */
export function HBars({
  rows,
  format = (n: number) => String(n),
  height,
}: {
  rows: { label: string; value: number; color: string }[];
  format?: (n: number) => string;
  height?: number;
}) {
  const dark = useDark();
  const b = base(dark);
  const opts: ApexOptions = {
    ...b,
    colors: rows.map((r) => r.color),
    plotOptions: {
      bar: { horizontal: true, distributed: true, barHeight: '62%', borderRadius: 6 },
    },
    dataLabels: {
      enabled: true,
      formatter: (v: number) => format(v),
      style: { fontSize: '11px', fontWeight: 600 },
      offsetX: 2,
    },
    legend: { show: false },
    grid: { ...b.grid, xaxis: { lines: { show: true } }, yaxis: { lines: { show: false } } },
    xaxis: { ...b.xaxis, categories: rows.map((r) => r.label), labels: { show: false } },
    yaxis: {
      labels: { style: { colors: dark ? '#cbd2db' : '#374151', fontSize: '12px' }, maxWidth: 120 },
    },
    tooltip: { theme: dark ? 'dark' : 'light', y: { formatter: (v: number) => format(v) } },
  };
  return (
    <ReactApexChart
      type="bar"
      height={height ?? Math.max(120, rows.length * 46 + 20)}
      options={opts}
      series={[{ name: 'Value', data: rows.map((r) => r.value) }]}
    />
  );
}

/** Concentric rings, each a percentage. */
export function Radial({
  items,
  center,
  sub,
  height = 230,
}: {
  items: { label: string; pct: number; color: string }[];
  center?: string;
  sub?: string;
  height?: number;
}) {
  const dark = useDark();
  const opts: ApexOptions = {
    ...base(dark),
    labels: items.map((i) => i.label),
    colors: items.map((i) => i.color),
    stroke: { lineCap: 'round' },
    plotOptions: {
      radialBar: {
        hollow: { size: '38%' },
        track: { background: dark ? '#323840' : '#eef0f4', margin: 6 },
        dataLabels: {
          name: { fontSize: '12px', color: dark ? '#9aa4b1' : '#6b7280' },
          value: {
            fontSize: '20px',
            fontWeight: 600,
            color: dark ? '#e5e7eb' : '#1f2937',
            formatter: (v: number) => `${Math.round(v)}%`,
          },
          total: {
            show: !!center,
            label: sub || 'Total',
            formatter: () => center || '',
          },
        },
      },
    },
    legend: { show: true, position: 'bottom', labels: { colors: dark ? '#9aa4b1' : '#6b7280' } },
  };
  return (
    <ReactApexChart
      type="radialBar"
      height={height}
      options={opts}
      series={items.map((i) => Math.max(0, Math.min(100, Math.round(i.pct))))}
    />
  );
}

/** Half-circle gauge. */
export function Gauge({
  pct,
  label,
  color = COLORS.success,
  height = 190,
}: {
  pct: number;
  label: string;
  color?: string;
  height?: number;
}) {
  const dark = useDark();
  const opts: ApexOptions = {
    ...base(dark),
    colors: [color],
    labels: [label],
    fill: {
      type: 'gradient',
      gradient: { shade: 'dark', type: 'horizontal', gradientToColors: [color], stops: [0, 100] },
    },
    stroke: { lineCap: 'round' },
    plotOptions: {
      radialBar: {
        startAngle: -110,
        endAngle: 110,
        hollow: { size: '62%' },
        track: { background: dark ? '#323840' : '#eef0f4', strokeWidth: '100%' },
        dataLabels: {
          name: { offsetY: 28, fontSize: '12px', color: dark ? '#9aa4b1' : '#6b7280' },
          value: {
            offsetY: -14,
            fontSize: '28px',
            fontWeight: 700,
            color: dark ? '#e5e7eb' : '#1f2937',
            formatter: (v: number) => `${Math.round(v)}%`,
          },
        },
      },
    },
  };
  return (
    <ReactApexChart
      type="radialBar"
      height={height}
      options={opts}
      series={[Math.max(0, Math.min(100, Math.round(pct)))]}
    />
  );
}

/** Several smooth lines or areas on one axis. */
export function Lines({
  categories,
  series,
  area = true,
  format = (n: number) => String(Math.round(n)),
  height = 240,
}: {
  categories: string[];
  series: { name: string; data: number[]; color: string }[];
  area?: boolean;
  format?: (n: number) => string;
  height?: number;
}) {
  const dark = useDark();
  const b = base(dark);
  const opts: ApexOptions = {
    ...b,
    colors: series.map((s) => s.color),
    stroke: { curve: 'monotoneCubic', width: 3 },
    fill: area
      ? { type: 'gradient', gradient: { opacityFrom: 0.38, opacityTo: 0.02, stops: [0, 95] } }
      : { type: 'solid', opacity: 1 },
    markers: { size: 4, strokeWidth: 2, hover: { size: 6 } },
    xaxis: { ...b.xaxis, categories },
    yaxis: {
      labels: {
        style: { colors: dark ? '#9aa4b1' : '#6b7280', fontSize: '11px' },
        formatter: (v: number) => format(v),
      },
    },
    tooltip: { theme: dark ? 'dark' : 'light', y: { formatter: (v: number) => format(v) } },
  };
  return (
    <ReactApexChart
      type={area ? 'area' : 'line'}
      height={height}
      options={opts}
      series={series.map((s) => ({ name: s.name, data: s.data }))}
    />
  );
}

/** Columns plus a line on the same axis (e.g. billed columns, collected line). */
export function Combo({
  categories,
  columns,
  line,
  format = (n: number) => String(Math.round(n)),
  height = 250,
}: {
  categories: string[];
  columns: { name: string; data: number[]; color: string };
  line: { name: string; data: number[]; color: string };
  format?: (n: number) => string;
  height?: number;
}) {
  const dark = useDark();
  const b = base(dark);
  const opts: ApexOptions = {
    ...b,
    chart: { ...b.chart, type: 'line' },
    colors: [columns.color, line.color],
    stroke: { width: [0, 4], curve: 'monotoneCubic' },
    plotOptions: { bar: { columnWidth: '46%', borderRadius: 6, borderRadiusApplication: 'end' } },
    fill: {
      type: ['gradient', 'solid'],
      gradient: { shade: 'light', type: 'vertical', opacityFrom: 1, opacityTo: 0.6 },
    },
    markers: { size: [0, 5], strokeWidth: 2, hover: { size: 7 } },
    xaxis: { ...b.xaxis, categories },
    yaxis: {
      labels: {
        style: { colors: dark ? '#9aa4b1' : '#6b7280', fontSize: '11px' },
        formatter: (v: number) => format(v),
      },
    },
    tooltip: { theme: dark ? 'dark' : 'light', y: { formatter: (v: number) => format(v) } },
  };
  return (
    <ReactApexChart
      type="line"
      height={height}
      options={opts}
      series={[
        { name: columns.name, type: 'column', data: columns.data },
        { name: line.name, type: 'line', data: line.data },
      ]}
    />
  );
}

/** Polar area: slice radius shows the value. */
export function Polar({
  parts,
  format = (n: number) => String(n),
  height = 260,
}: {
  parts: { label: string; value: number; color: string }[];
  format?: (n: number) => string;
  height?: number;
}) {
  const dark = useDark();
  const opts: ApexOptions = {
    ...base(dark),
    labels: parts.map((p) => p.label),
    colors: parts.map((p) => p.color),
    stroke: { width: 1, colors: [dark ? '#212529' : '#ffffff'] },
    fill: { opacity: 0.9 },
    yaxis: { show: false },
    plotOptions: {
      polarArea: {
        rings: { strokeColor: dark ? '#323840' : '#eef0f4' },
        spokes: { connectorColors: dark ? '#323840' : '#eef0f4' },
      },
    },
    tooltip: { theme: dark ? 'dark' : 'light', y: { formatter: (v: number) => format(v) } },
  };
  return (
    <ReactApexChart
      type="polarArea"
      height={height}
      options={opts}
      series={parts.map((p) => p.value)}
    />
  );
}

/** Coloured number tile used for "needs attention" style counters. */
export function Tile({
  label,
  value,
  icon,
  color,
  to,
}: {
  label: string;
  value: ReactNode;
  icon: string;
  color: string;
  to?: string;
}) {
  const inner = (
    <div
      className="flex items-center gap-3 rounded-lg border p-3 transition hover:-translate-y-0.5 hover:shadow-card"
      style={{
        borderColor: `${color}40`,
        background: `linear-gradient(135deg, ${color}1f, ${color}08)`,
      }}
    >
      <span
        className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-white shadow"
        style={{ background: `linear-gradient(135deg, ${color}, ${color}bb)` }}
      >
        <Icon name={icon} size={18} />
      </span>
      <div className="min-w-0">
        <p className="text-xl font-semibold leading-tight text-heading">{value}</p>
        <p className="text-xs leading-tight text-muted">{label}</p>
      </div>
    </div>
  );
  return to ? <Link to={to}>{inner}</Link> : inner;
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
  icon,
}: {
  accent?: string;
  icon?: string;
  title: string;
  children: ReactNode;
  right?: ReactNode;
  className?: string;
}) => (
  <section
    className={`card flex flex-col overflow-hidden ${className}`}
    style={accent ? { borderTop: `3px solid ${accent}` } : undefined}
  >
    <header
      className="flex items-center justify-between gap-2 border-b border-line px-5 py-3"
      style={
        accent ? { background: `linear-gradient(90deg, ${accent}24, ${accent}05 70%)` } : undefined
      }
    >
      <h5 className="flex items-center gap-2.5 text-sm font-semibold">
        {accent &&
          (icon ? (
            <span
              className="grid h-8 w-8 place-items-center rounded-full text-white shadow"
              style={{ background: `linear-gradient(135deg, ${accent}, ${accent}aa)` }}
            >
              <Icon name={icon} size={16} />
            </span>
          ) : (
            <i className="h-2.5 w-2.5 rounded-full" style={{ background: accent }} />
          ))}
        {title}
      </h5>
      {right}
    </header>
    <div
      className="flex flex-1 flex-col p-5"
      style={
        accent
          ? { background: `radial-gradient(circle at 100% 0%, ${accent}14, transparent 55%)` }
          : undefined
      }
    >
      {children}
    </div>
  </section>
);
