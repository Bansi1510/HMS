import { useEffect, useState, type ReactNode } from 'react';
import Select from '../../components/ui/Select';
import { useOptions } from '../../hooks/useOptions';

export const MEALS = ['breakfast', 'lunch', 'snacks', 'dinner'] as const;
export const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const today = () => new Date().toISOString().slice(0, 10);
export const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

/** Hostel selector that starts on the first hostel; remembers nothing else. */
export function useHostelPick(allowAll = false) {
  const hostels = useOptions('/hostels', (h) => h.name);
  const [hostelId, setHostelId] = useState('');
  useEffect(() => {
    if (!allowAll && !hostelId && hostels.opts.length) setHostelId(hostels.opts[0].value);
  }, [hostels.opts, hostelId, allowAll]);
  const select = (
    <Select
      className="input max-w-[16rem]"
      aria-label="Hostel"
      value={hostelId}
      onChange={(e) => setHostelId(e.target.value)}
    >
      {allowAll ? (
        <option value="">All hostels</option>
      ) : (
        hostels.opts.length === 0 && <option value="">No hostels</option>
      )}
      {hostels.opts.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </Select>
  );
  return { hostelId, select, hostels };
}

export const Bar = ({ children }: { children: ReactNode }) => (
  <div className="flex flex-wrap items-center gap-2 border-b border-line p-3">{children}</div>
);
