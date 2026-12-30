import { useTheme, type ThemeSettings } from '../../lib/theme';
import { Icon } from '../ui/Icon';

function Group<K extends keyof ThemeSettings>({
  label,
  k,
  options,
}: {
  label: string;
  k: K;
  options: { v: ThemeSettings[K]; t: string }[];
}) {
  const { theme, set } = useTheme();
  return (
    <div className="mb-5">
      <div className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-muted">
        {label}
      </div>
      <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={label}>
        {options.map((o) => (
          <button
            key={String(o.v)}
            role="radio"
            aria-checked={theme[k] === o.v}
            onClick={() => set(k, o.v)}
            className={`rounded border px-3 py-1.5 text-xs capitalize ${theme[k] === o.v ? 'border-primary bg-primary/10 text-primary' : 'border-line text-ink hover:bg-page'}`}
          >
            {o.t}
          </button>
        ))}
      </div>
    </div>
  );
}
export function Customizer({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { reset } = useTheme();
  return (
    <>
      {open && <div className="fixed inset-0 z-[1040] bg-black/40" onClick={onClose} />}
      <aside
        aria-label="Theme customizer"
        className={`fixed inset-y-0 right-0 z-[1045] w-80 max-w-full overflow-y-auto bg-card shadow-pop transition-transform ${open ? 'translate-x-0' : 'translate-x-full'}`}
      >
        <div className="flex items-center justify-between bg-primary px-4 py-3 text-white">
          <div>
            <h5 className="!text-white">Theme Customizer</h5>
            <p className="text-xs opacity-80">Choose your preferred look</p>
          </div>
          <button onClick={onClose} aria-label="Close customizer">
            <Icon name="x" />
          </button>
        </div>
        <div className="p-4">
          <Group
            label="Layout mode"
            k="layoutMode"
            options={[
              { v: 'light', t: 'Light' },
              { v: 'dark', t: 'Dark' },
            ]}
          />
          <Group
            label="Theme color"
            k="themeColor"
            options={[
              { v: 'default', t: 'Default' },
              { v: 'green', t: 'Green' },
              { v: 'purple', t: 'Purple' },
              { v: 'blue', t: 'Blue' },
            ]}
          />
          <Group
            label="Sidebar color"
            k="sidebar"
            options={[
              { v: 'light', t: 'Light' },
              { v: 'dark', t: 'Dark' },
              { v: 'gradient', t: 'Gradient' },
              { v: 'gradient-2', t: 'Gradient 2' },
            ]}
          />
          <Group
            label="Sidebar size"
            k="sidebarSize"
            options={[
              { v: 'lg', t: 'Default' },
              { v: 'md', t: 'Compact' },
              { v: 'sm', t: 'Small (icons)' },
            ]}
          />
          <Group
            label="Topbar color"
            k="topbar"
            options={[
              { v: 'light', t: 'Light' },
              { v: 'dark', t: 'Dark' },
            ]}
          />
          <button className="btn-light w-full" onClick={reset}>
            Reset to default
          </button>
        </div>
      </aside>
    </>
  );
}
