import { useEffect, useState } from 'react';
import { Icon, hasIcon, iconifyId } from './Icon';
import { Spinner } from './Common';
import { useAppDispatch, useAppSelector } from '../../store/hooks';
import { searchIcons } from '../../slices/iconify/thunk';
import { selectIconResults } from '../../slices/iconify/reducer';

const SETS = [
  { prefix: 'lucide', label: 'Lucide' },
  { prefix: 'tabler', label: 'Tabler' },
  { prefix: 'mdi', label: 'Material' },
  { prefix: 'ph', label: 'Phosphor' },
  { prefix: 'solar', label: 'Solar' },
];

/**
 * Icon chooser backed by Iconify (https://iconify.design): search any icon set and pick one.
 * The stored value is the Iconify id ("lucide:shield"); empty means "use the default icon".
 */
export function IconPicker({
  value,
  onChange,
  disabled,
  compact,
}: {
  value?: string | null;
  onChange: (v: string) => void;
  disabled?: boolean;
  /** Smaller trigger for dense rows (menu order). */
  compact?: boolean;
}) {
  const dispatch = useAppDispatch();
  const res = useAppSelector(selectIconResults);
  const [open, setOpen] = useState(false);
  const [prefix, setPrefix] = useState('lucide');
  const [term, setTerm] = useState('');
  const [query, setQuery] = useState('');

  useEffect(() => {
    const t = setTimeout(() => setQuery(term.trim()), 350);
    return () => clearTimeout(t);
  }, [term]);
  useEffect(() => {
    if (open) void dispatch(searchIcons({ query, prefix }));
  }, [open, query, prefix, dispatch]);

  const current = hasIcon(value) ? iconifyId(value) : '';
  return (
    <div className="relative">
      <button
        type="button"
        disabled={disabled}
        onClick={() => setOpen((o) => !o)}
        className={`input flex items-center gap-2 text-left ${compact ? 'w-40' : ''} ${open ? 'border-primary ring-1 ring-primary/40' : ''}`}
        title="Choose an icon from Iconify"
      >
        <span className="grid h-6 w-6 shrink-0 place-items-center rounded bg-primary/10 text-primary">
          <Icon name={value || ''} size={16} />
        </span>
        <span className={`truncate ${current ? '' : 'text-muted'}`}>
          {current || 'Default icon'}
        </span>
      </button>
      {open && (
        <div className="absolute left-0 top-full z-[1080] mt-1 w-[22rem] max-w-[90vw] rounded-lg border border-line bg-card p-3 shadow-card">
          <div className="mb-2 flex flex-wrap gap-1">
            {SETS.map((s) => (
              <button
                key={s.prefix}
                type="button"
                onClick={() => setPrefix(s.prefix)}
                className={`rounded-full px-2.5 py-1 text-xs font-medium transition ${
                  prefix === s.prefix
                    ? 'bg-primary text-white'
                    : 'bg-page text-muted hover:text-primary'
                }`}
              >
                {s.label}
              </button>
            ))}
          </div>
          <input
            autoFocus
            className="input mb-2"
            placeholder="Search icons (e.g. bed, wallet, shield)…"
            value={term}
            onChange={(e) => setTerm(e.target.value)}
          />
          <div className="max-h-56 overflow-y-auto rounded border border-line p-1">
            {res.status === 'loading' && !res.data ? (
              <div className="grid place-items-center py-8">
                <Spinner />
              </div>
            ) : res.status === 'error' ? (
              <p className="p-3 text-xs text-danger">
                {res.error?.message || 'Icon search failed'}
              </p>
            ) : !res.data?.length ? (
              <p className="p-3 text-xs text-muted">No icons found</p>
            ) : (
              <div className="grid grid-cols-8 gap-1">
                {res.data.map((id) => (
                  <button
                    key={id}
                    type="button"
                    title={id}
                    onClick={() => {
                      onChange(id);
                      setOpen(false);
                    }}
                    className={`grid h-9 w-9 place-items-center rounded transition hover:bg-primary/10 hover:text-primary ${
                      id === current ? 'bg-primary/15 text-primary ring-1 ring-primary' : ''
                    }`}
                  >
                    <Icon name={id} size={20} />
                  </button>
                ))}
              </div>
            )}
          </div>
          <div className="mt-2 flex items-center justify-between text-xs">
            <span className="text-muted">Icons by Iconify</span>
            <div className="flex gap-1">
              <button
                type="button"
                className="btn-light btn-sm"
                onClick={() => {
                  onChange('');
                  setOpen(false);
                }}
              >
                Use default
              </button>
              <button type="button" className="btn-light btn-sm" onClick={() => setOpen(false)}>
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
