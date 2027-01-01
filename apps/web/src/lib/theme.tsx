import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

export interface ThemeSettings {
  layoutMode: 'light' | 'dark';
  sidebar: 'light' | 'dark' | 'gradient' | 'gradient-2';
  sidebarSize: 'lg' | 'md' | 'sm';
  topbar: 'light' | 'dark';
  themeColor: ThemeColor;
  /** Hex colour used when themeColor is 'custom'. */
  customColor: string;
}
export type ThemeColor =
  | 'default'
  | 'green'
  | 'purple'
  | 'blue'
  | 'teal'
  | 'orange'
  | 'red'
  | 'pink'
  | 'indigo'
  | 'custom';
export const DEFAULT_THEME: ThemeSettings = {
  layoutMode: 'light',
  sidebar: 'light',
  sidebarSize: 'lg',
  topbar: 'light',
  themeColor: 'default',
  customColor: '#2563eb',
};

const hexToRgb = (hex: string) => {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const KEY = 'hms.theme';
const load = (): ThemeSettings => {
  try {
    return { ...DEFAULT_THEME, ...JSON.parse(localStorage.getItem(KEY) || '{}') };
  } catch {
    return DEFAULT_THEME;
  }
};

interface Ctx {
  theme: ThemeSettings;
  set: <K extends keyof ThemeSettings>(k: K, v: ThemeSettings[K]) => void;
  reset: () => void;
}
const ThemeCtx = createContext<Ctx>(null as unknown as Ctx);
export const useTheme = () => useContext(ThemeCtx);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setTheme] = useState<ThemeSettings>(load);
  useEffect(() => {
    const el = document.documentElement;
    el.setAttribute('data-layout-mode', theme.layoutMode);
    el.setAttribute('data-sidebar', theme.sidebar);
    el.setAttribute('data-sidebar-size', theme.sidebarSize);
    el.setAttribute('data-topbar', theme.topbar);
    el.setAttribute('data-theme-color', theme.themeColor);
    const rgb = theme.themeColor === 'custom' ? hexToRgb(theme.customColor) : null;
    if (rgb) {
      el.style.setProperty('--primary', rgb.join(' '));
      el.style.setProperty('--secondary', rgb.join(' '));
    } else {
      el.style.removeProperty('--primary');
      el.style.removeProperty('--secondary');
    }
    localStorage.setItem(KEY, JSON.stringify(theme));
  }, [theme]);
  const value: Ctx = {
    theme,
    set: (k, v) => setTheme((t) => ({ ...t, [k]: v })),
    reset: () => setTheme(DEFAULT_THEME),
  };
  return <ThemeCtx.Provider value={value}>{children}</ThemeCtx.Provider>;
}
