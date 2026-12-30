import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

export interface ThemeSettings {
  layoutMode: 'light' | 'dark';
  sidebar: 'light' | 'dark' | 'gradient' | 'gradient-2';
  sidebarSize: 'lg' | 'md' | 'sm';
  topbar: 'light' | 'dark';
  themeColor: 'default' | 'green' | 'purple' | 'blue';
}
export const DEFAULT_THEME: ThemeSettings = {
  layoutMode: 'light',
  sidebar: 'light',
  sidebarSize: 'lg',
  topbar: 'light',
  themeColor: 'default',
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
    localStorage.setItem(KEY, JSON.stringify(theme));
  }, [theme]);
  const value: Ctx = {
    theme,
    set: (k, v) => setTheme((t) => ({ ...t, [k]: v })),
    reset: () => setTheme(DEFAULT_THEME),
  };
  return <ThemeCtx.Provider value={value}>{children}</ThemeCtx.Provider>;
}
