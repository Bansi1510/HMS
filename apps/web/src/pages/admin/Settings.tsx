import type { ReactNode } from 'react';
import { DEFAULT_THEME, useTheme, type ThemeColor, type ThemeSettings } from '../../lib/theme';
import { PageHeader } from '../../components/ui/Common';
import { Icon } from '../../components/ui/Icon';
import { useToast } from '../../components/ui/Toast';

const COLORS: { v: ThemeColor; t: string; rgb: string }[] = [
  { v: 'default', t: 'Royal blue', rgb: '37 99 235' },
  { v: 'blue', t: 'Sky blue', rgb: '53 119 241' },
  { v: 'indigo', t: 'Indigo', rgb: '79 70 229' },
  { v: 'purple', t: 'Purple', rgb: '100 80 220' },
  { v: 'pink', t: 'Pink', rgb: '219 39 119' },
  { v: 'red', t: 'Red', rgb: '220 38 38' },
  { v: 'orange', t: 'Orange', rgb: '234 88 12' },
  { v: 'green', t: 'Green', rgb: '10 179 156' },
  { v: 'teal', t: 'Teal', rgb: '13 148 136' },
];

function Section({ title, hint, children }: { title: string; hint: string; children: ReactNode }) {
  return (
    <section className="card p-5">
      <h5 className="text-sm font-semibold text-heading">{title}</h5>
      <p className="mb-4 text-xs text-muted">{hint}</p>
      {children}
    </section>
  );
}

/** A row of big selectable tiles, each drawing a miniature of the option. */
function Choice<K extends keyof ThemeSettings>({
  k,
  options,
}: {
  k: K;
  options: { v: ThemeSettings[K]; t: string; icon?: string; preview?: ReactNode }[];
}) {
  const { theme, set } = useTheme();
  return (
    <div className="flex flex-wrap gap-3" role="radiogroup">
      {options.map((o) => {
        const on = theme[k] === o.v;
        return (
          <button
            key={String(o.v)}
            role="radio"
            aria-checked={on}
            onClick={() => set(k, o.v)}
            className={`w-32 rounded-lg border-2 p-2 text-left transition ${on ? 'border-primary bg-primary/5' : 'border-line hover:border-primary/50'}`}
          >
            <div className="mb-2 flex h-16 items-center justify-center overflow-hidden rounded bg-page">
              {o.preview ?? (o.icon && <Icon name={o.icon} size={26} />)}
            </div>
            <div className="flex items-center justify-between text-xs font-medium text-heading">
              {o.t}
              {on && <Icon name="check" size={14} className="text-primary" />}
            </div>
          </button>
        );
      })}
    </div>
  );
}

const Mini = ({ side, top, dark }: { side: string; top: string; dark?: boolean }) => (
  <div className={`flex h-full w-full ${dark ? 'bg-[#1a1d21]' : 'bg-[#f3f3f9]'}`}>
    <div className="h-full w-1/4" style={{ background: side }} />
    <div className="flex flex-1 flex-col">
      <div className="h-1/4" style={{ background: top }} />
      <div className="m-1.5 flex-1 rounded-sm" style={{ background: dark ? '#292e32' : '#fff' }} />
    </div>
  </div>
);

export default function Settings() {
  const { theme, set, reset } = useTheme();
  const toast = useToast();
  const changed = JSON.stringify(theme) !== JSON.stringify(DEFAULT_THEME);
  const dark = theme.layoutMode === 'dark';

  return (
    <div>
      <PageHeader
        title="Settings"
        trail={['Settings', 'Theme setup']}
        actions={
          <button
            className="btn-light"
            disabled={!changed}
            onClick={() => {
              reset();
              toast.toast('success', 'Theme reset to default');
            }}
          >
            <Icon name="lucide:rotate-ccw" size={16} /> Reset to default
          </button>
        }
      />
      <div className="grid gap-4 xl:grid-cols-2">
        <Section title="Appearance" hint="Light or dark interface. Grids and charts follow it.">
          <Choice
            k="layoutMode"
            options={[
              { v: 'light', t: 'Light', preview: <Mini side="#fff" top="#fff" /> },
              { v: 'dark', t: 'Dark', preview: <Mini side="#292e32" top="#292e32" dark /> },
            ]}
          />
        </Section>

        <Section
          title="Theme colour"
          hint="Primary colour for buttons, links, charts and highlights."
        >
          <div className="flex flex-wrap items-center gap-3">
            {COLORS.map((c) => {
              const on = theme.themeColor === c.v;
              return (
                <button
                  key={c.v}
                  title={c.t}
                  aria-label={c.t}
                  aria-pressed={on}
                  onClick={() => set('themeColor', c.v)}
                  className={`flex h-10 w-10 items-center justify-center rounded-full text-white ring-offset-2 ring-offset-card transition ${on ? 'ring-2 ring-primary' : 'hover:scale-110'}`}
                  style={{ background: `rgb(${c.rgb})` }}
                >
                  {on && <Icon name="check" size={18} />}
                </button>
              );
            })}
            <label
              title="Custom colour"
              className={`relative flex h-10 cursor-pointer items-center gap-2 rounded-full border px-3 text-xs ring-offset-2 ring-offset-card ${theme.themeColor === 'custom' ? 'border-primary ring-2 ring-primary' : 'border-line'}`}
            >
              <span
                className="h-5 w-5 rounded-full border border-line"
                style={{ background: theme.customColor }}
              />
              Custom
              <input
                type="color"
                value={theme.customColor}
                aria-label="Custom theme colour"
                className="absolute inset-0 cursor-pointer opacity-0"
                onChange={(e) => {
                  set('customColor', e.target.value);
                  set('themeColor', 'custom');
                }}
              />
            </label>
          </div>
        </Section>

        <Section title="Sidebar colour" hint="Background style of the left menu.">
          <Choice
            k="sidebar"
            options={[
              { v: 'light', t: 'Light', preview: <Mini side="#fff" top="#fff" dark={dark} /> },
              { v: 'dark', t: 'Dark', preview: <Mini side="#242938" top="#fff" dark={dark} /> },
              {
                v: 'gradient',
                t: 'Gradient',
                preview: <Mini side="linear-gradient(#2563eb,#0ab39c)" top="#fff" dark={dark} />,
              },
              {
                v: 'gradient-2',
                t: 'Gradient 2',
                preview: <Mini side="linear-gradient(#299cdb,#3577f1)" top="#fff" dark={dark} />,
              },
            ]}
          />
        </Section>

        <Section
          title="Sidebar size"
          hint="Width of the menu. Small shows icons only with a flyout."
        >
          <Choice
            k="sidebarSize"
            options={[
              { v: 'lg', t: 'Default', icon: 'lucide:panel-left' },
              { v: 'md', t: 'Compact', icon: 'lucide:panel-left' },
              { v: 'sm', t: 'Icons only', icon: 'lucide:panel-left' },
            ]}
          />
        </Section>

        <Section title="Topbar colour" hint="Header bar across the top of each page.">
          <Choice
            k="topbar"
            options={[
              { v: 'light', t: 'Light', preview: <Mini side="#fff" top="#fff" dark={dark} /> },
              { v: 'dark', t: 'Dark', preview: <Mini side="#fff" top="#242938" dark={dark} /> },
            ]}
          />
        </Section>

        <Section title="Preview" hint="Your choices apply instantly and are saved in this browser.">
          <div className="space-y-3">
            <div className="flex flex-wrap gap-2">
              <button className="btn-primary">Primary</button>
              <button className="btn-light">Light</button>
              <span className="badge bg-primary/10 text-primary">Badge</span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-line">
              <div className="h-full w-2/3 rounded-full bg-primary" />
            </div>
            <p className="text-xs text-muted">
              Theme settings are personal: they change only how you see the app, not other users.
            </p>
          </div>
        </Section>
      </div>
    </div>
  );
}
