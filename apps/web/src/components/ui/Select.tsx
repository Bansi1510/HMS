import {
  Children,
  Fragment,
  isValidElement,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type ReactElement,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';

type Opt = { value: string; label: ReactNode; disabled: boolean };

type Props = {
  value?: string | number | null;
  onChange?: (e: ChangeEvent<HTMLSelectElement>) => void;
  className?: string;
  disabled?: boolean;
  required?: boolean;
  children?: ReactNode;
  id?: string;
  name?: string;
  title?: string;
  'aria-label'?: string;
};

// Flatten <option> children (also through fragments and arrays) into a list.
function collect(nodes: ReactNode, out: Opt[]) {
  Children.forEach(nodes, (n) => {
    if (!isValidElement(n)) return;
    const el = n as ReactElement<{
      value?: string | number;
      disabled?: boolean;
      children?: ReactNode;
    }>;
    if (el.type === Fragment) return collect(el.props.children, out);
    if (el.type === 'option') {
      const label = el.props.children;
      const text = Children.toArray(label).join('');
      out.push({
        value: String(el.props.value ?? text),
        label,
        disabled: !!el.props.disabled,
      });
    }
  });
}

/**
 * Themed replacement for the native <select>: same props (value / onChange with
 * e.target.value / <option> children), but the list is rendered in the app theme.
 */
export default function Select({
  value,
  onChange,
  className = 'input',
  disabled,
  children,
  id,
  title,
  ...rest
}: Props) {
  const opts = useMemo(() => {
    const o: Opt[] = [];
    collect(children, o);
    return o;
  }, [children]);
  const cur = String(value ?? '');
  const selected = opts.find((o) => o.value === cur);
  const [open, setOpen] = useState(false);
  const [hi, setHi] = useState(0);
  const [pos, setPos] = useState({ left: 0, top: 0, width: 0, up: false });
  const btn = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLUListElement>(null);

  const place = useCallback(() => {
    const r = btn.current?.getBoundingClientRect();
    if (!r) return;
    const room = window.innerHeight - r.bottom;
    const up = room < 240 && r.top > room;
    setPos({
      left: r.left,
      width: Math.max(r.width, 140),
      top: up ? r.top - 4 : r.bottom + 4,
      up,
    });
  }, []);

  useLayoutEffect(() => {
    if (open) place();
  }, [open, place]);

  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => {
      if (list.current?.contains(e.target as Node) || btn.current?.contains(e.target as Node))
        return;
      setOpen(false);
    };
    const scroll = (e: Event) => {
      if (!list.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    window.addEventListener('scroll', scroll, true);
    window.addEventListener('resize', place);
    return () => {
      document.removeEventListener('mousedown', close);
      window.removeEventListener('scroll', scroll, true);
      window.removeEventListener('resize', place);
    };
  }, [open, place]);

  useEffect(() => {
    if (open) list.current?.querySelector('[data-hi=true]')?.scrollIntoView({ block: 'nearest' });
  }, [open, hi]);

  const pick = (o: Opt) => {
    if (o.disabled) return;
    setOpen(false);
    btn.current?.focus();
    if (o.value !== cur)
      onChange?.({ target: { value: o.value }, currentTarget: { value: o.value } } as never);
  };

  const onKey = (e: React.KeyboardEvent) => {
    if (disabled) return;
    if (!open) {
      if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key)) {
        e.preventDefault();
        setHi(
          Math.max(
            0,
            opts.findIndex((o) => o.value === cur),
          ),
        );
        setOpen(true);
      }
      return;
    }
    if (e.key === 'Escape') setOpen(false);
    else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHi((h) => Math.min(opts.length - 1, h + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHi((h) => Math.max(0, h - 1));
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (opts[hi]) pick(opts[hi]);
    } else if (e.key === 'Tab') setOpen(false);
  };

  return (
    <>
      <button
        ref={btn}
        id={id}
        type="button"
        title={title}
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={rest['aria-label']}
        onClick={() => {
          setHi(
            Math.max(
              0,
              opts.findIndex((o) => o.value === cur),
            ),
          );
          setOpen((v) => !v);
        }}
        onKeyDown={onKey}
        className={`hms-select ${className} ${open ? 'is-open' : ''}`}
      >
        <span className={`truncate ${selected ? '' : 'text-muted'}`}>
          {selected ? selected.label : '\u00a0'}
        </span>
        <svg
          className="hms-select-chev"
          width="12"
          height="12"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>
      {open &&
        createPortal(
          <ul
            ref={list}
            role="listbox"
            className="hms-select-list"
            style={{
              left: pos.left,
              minWidth: pos.width,
              top: pos.top,
              transform: pos.up ? 'translateY(-100%)' : undefined,
            }}
          >
            {opts.map((o, i) => (
              <li
                key={o.value + i}
                role="option"
                aria-selected={o.value === cur}
                aria-disabled={o.disabled}
                data-hi={i === hi}
                className={`hms-select-opt ${o.value === cur ? 'is-sel' : ''} ${
                  i === hi ? 'is-hi' : ''
                } ${o.disabled ? 'is-dis' : ''}`}
                onMouseEnter={() => setHi(i)}
                onMouseDown={(e) => {
                  e.preventDefault();
                  pick(o);
                }}
              >
                <span className="truncate">{o.label}</span>
                {o.value === cur && (
                  <svg
                    width="13"
                    height="13"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="3"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="m5 12 5 5L20 7" />
                  </svg>
                )}
              </li>
            ))}
          </ul>,
          document.body,
        )}
    </>
  );
}
