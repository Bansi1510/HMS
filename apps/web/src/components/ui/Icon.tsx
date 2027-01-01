import { Icon as Iconify } from '@iconify/react';
// Small inline icon set (stroke icons). Catalogue icon names map here; unknown names fall back to a circle,
// like College ERP's sub-menu bullets.
const P: Record<string, string> = {
  ban: 'M12 21a9 9 0 100-18 9 9 0 000 18zM5.6 5.6l12.8 12.8',
  undo: 'M9 14L4 9l5-5M4 9h10a6 6 0 010 12h-3',
  play: 'M7 4l13 8-13 8z',
  pause: 'M8 5v14M16 5v14',
  receipt: 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6',
  login: 'M15 21h4V3h-4M8 17l-5-5 5-5M3 12h12',
  star: 'M12 3l2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.3 6.4 20.2l1.1-6.2L3 9.6l6.2-.9z',
  print: 'M6 9V3h12v6M6 18H4v-7h16v7h-2M7 14h10v7H7z',
  unlink: 'M9 15l6-6M7 12l-2 2a3.5 3.5 0 005 5l2-2M17 12l2-2a3.5 3.5 0 00-5-5l-2 2',
  shield: 'M12 3l8 3v6c0 4.5-3.2 8-8 9-4.8-1-8-4.5-8-9V6z',
  'credit-card': 'M3 6h18v12H3zM3 10h18M7 15h3',
  building: 'M5 21V4h9v17M14 9h5v12M8 8h3M8 12h3M8 16h3M3 21h18',
  users:
    'M9 11a3.5 3.5 0 100-7 3.5 3.5 0 000 7zM2.5 20c0-3.5 3-5.5 6.5-5.5s6.5 2 6.5 5.5M16 4.5a3.5 3.5 0 010 6.5M18 14.8c2 .7 3.5 2.3 3.5 5.2',
  bed: 'M3 19V6M3 15h18v4M21 15v-3a3 3 0 00-3-3h-7v6M7 12a1.8 1.8 0 100-3.6 1.8 1.8 0 000 3.6z',
  wallet: 'M3 7a2 2 0 012-2h13v4M3 7v11a2 2 0 002 2h15V9H5a2 2 0 01-2-2zM16 14.5h2',
  'calendar-check': 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4M9 15l2 2 4-4',
  utensils: 'M6 3v8M4 3v5a2 2 0 004 0V3M6 11v10M17 21V3c-2.5 1-4 4-4 8h4',
  door: 'M6 21V4h12v17M3 21h18M14 12v.01',
  'id-card':
    'M3 5h18v14H3zM8 12a2 2 0 100-4 2 2 0 000 4zM5 16c.5-1.5 1.7-2 3-2s2.5.5 3 2M14 9h4M14 13h3',
  wrench: 'M14.5 6.5a4 4 0 005 5L21 13l-8 8-4-4 8-8zM9 17l-4 4',
  boxes: 'M3 8l9-5 9 5-9 5zM3 8v8l9 5 9-5V8M12 13v8',
  bell: 'M6 16V11a6 6 0 1112 0v5l2 2H4zM10 21a2 2 0 004 0',
  chart: 'M4 20V4M4 20h16M8 16v-5M12 16V8M16 16v-8',
  settings:
    'M12 15a3 3 0 100-6 3 3 0 000 6zM19 12a7 7 0 00-.1-1.2l2-1.5-2-3.4-2.3.9a7 7 0 00-2-1.2L14.3 3h-4l-.4 2.6a7 7 0 00-2 1.2l-2.3-.9-2 3.4 2 1.5a7 7 0 000 2.4l-2 1.5 2 3.4 2.3-.9a7 7 0 002 1.2l.4 2.6h4l.4-2.6a7 7 0 002-1.2l2.3.9 2-3.4-2-1.5c.1-.4.1-.8.1-1.2z',
  home: 'M3 11l9-8 9 8M5 10v10h5v-6h4v6h5V10',
  menu: 'M4 6h16M4 12h16M4 18h16',
  search: 'M11 18a7 7 0 100-14 7 7 0 000 14zM21 21l-5-5',
  sun: 'M12 16a4 4 0 100-8 4 4 0 000 8zM12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4',
  moon: 'M21 13a8 8 0 11-10-10 6.5 6.5 0 0010 10z',
  logout: 'M9 21H5V3h4M16 17l5-5-5-5M21 12H9',
  'chevron-down': 'M6 9l6 6 6-6',
  'chevron-right': 'M9 6l6 6-6 6',
  'chevron-left': 'M15 6l-6 6 6 6',
  plus: 'M12 5v14M5 12h14',
  edit: 'M4 20h4L19 9l-4-4L4 16zM14 6l4 4',
  trash: 'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3',
  x: 'M6 6l12 12M18 6L6 18',
  check: 'M5 12l5 5 9-10',
  key: 'M15 9a4 4 0 11-3.5 6L4 22v-3l2-2h2v-2l3.5-3.5A4 4 0 0115 9z',
  copy: 'M9 9h11v11H9zM5 15V4h11',
  up: 'M12 19V5M6 11l6-6 6 6',
  down: 'M12 5v14M6 13l6 6 6-6',
  eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 15a3 3 0 100-6 3 3 0 000 6z',
  'eye-off':
    'M3 3l18 18M10.6 6.2A9 9 0 0112 6c6 0 10 6 10 6a17 17 0 01-3 3.5M6.5 7.5A17 17 0 002 12s4 7 10 7a9 9 0 004-1',
  palette:
    'M12 3a9 9 0 100 18c1.5 0 2-1 1.5-2s0-2 1.5-2h2a3 3 0 003-3c0-5-4-11-8-11zM7.5 11h.01M10 7.5h.01M14.5 7.5h.01',
  dashboard: 'M4 4h7v9H4zM13 4h7v5h-7zM13 11h7v9h-7zM4 15h7v5H4z',
  list: 'M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01',
  lock: 'M6 11h12v10H6zM8 11V7a4 4 0 018 0v4',
  shuffle: 'M3 7h4l10 10h4M3 17h4l3-3M14 10l3-3h4M18 4l3 3-3 3M18 14l3 3-3 3',
  circle: 'M12 12m-3 0a3 3 0 106 0 3 3 0 10-6 0',
  info: 'M12 8h.01M11 12h1v5h1M12 21a9 9 0 100-18 9 9 0 000 18z',
  alert: 'M12 3l10 18H2zM12 10v5M12 18h.01',
  branch: 'M6 3v12M6 15a3 3 0 100 6 3 3 0 000-6zM18 9a3 3 0 100-6 3 3 0 000 6zM18 9c0 5-6 4-12 6',
};
/** Built-in names used by the catalogue / code, mapped to their Iconify equivalents (Lucide set). */
const LEGACY: Record<string, string> = {
  ban: 'ban',
  undo: 'undo-2',
  play: 'play',
  pause: 'pause',
  receipt: 'receipt',
  login: 'log-in',
  star: 'star',
  print: 'printer',
  unlink: 'unlink',
  shield: 'shield',
  'credit-card': 'credit-card',
  building: 'building-2',
  users: 'users',
  bed: 'bed-double',
  wallet: 'wallet',
  'calendar-check': 'calendar-check',
  utensils: 'utensils',
  door: 'door-open',
  'id-card': 'id-card',
  wrench: 'wrench',
  boxes: 'boxes',
  bell: 'bell',
  chart: 'chart-column',
  settings: 'settings',
  home: 'house',
  menu: 'menu',
  search: 'search',
  sun: 'sun',
  moon: 'moon',
  logout: 'log-out',
  'chevron-down': 'chevron-down',
  'chevron-right': 'chevron-right',
  'chevron-left': 'chevron-left',
  plus: 'plus',
  edit: 'pencil',
  trash: 'trash-2',
  x: 'x',
  check: 'check',
  key: 'key-round',
  copy: 'copy',
  up: 'arrow-up',
  down: 'arrow-down',
  eye: 'eye',
  'eye-off': 'eye-off',
  palette: 'palette',
  dashboard: 'layout-dashboard',
  list: 'list',
  lock: 'lock',
  shuffle: 'shuffle',
  circle: 'circle',
  info: 'info',
  alert: 'triangle-alert',
  branch: 'git-branch',
};
/** Any stored icon name -> an Iconify id (`prefix:name`). Unknown / empty names fall back to a circle. */
export const iconifyId = (name?: string | null) =>
  name && name.includes(':') ? name : `lucide:${LEGACY[name || ''] || 'circle'}`;

/** True when the stored name is a real icon (an Iconify id or a known built-in name), false for empty / unknown ones. */
export const hasIcon = (name?: string | null) => !!name && (name.includes(':') || name in LEGACY);

export function Icon({
  name,
  size = 18,
  className = '',
}: {
  name?: string;
  size?: number;
  className?: string;
}) {
  const id = iconifyId(name);
  // every icon loops one of four gentle animations, offset per icon so a menu never moves in lock-step
  let h = 0;
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const d = (name && P[name]) || P.circle;
  return (
    <Iconify
      icon={id}
      width={size}
      height={size}
      className={`hms-icon hms-ic-${h % 4} ${className}`}
      style={{ animationDelay: `-${(h % 30) / 10}s` }}
      aria-hidden="true"
      fallback={
        <svg
          width={size}
          height={size}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          className={className}
          aria-hidden="true"
        >
          <path d={d} />
        </svg>
      }
    />
  );
}
