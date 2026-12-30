import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';
import { Icon } from './Icon';
type T = { id: number; kind: 'success' | 'error' | 'info'; text: string };
const Ctx = createContext<{ toast: (kind: T['kind'], text: string) => void }>({ toast: () => {} });
export const useToast = () => useContext(Ctx);
export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<T[]>([]);
  const toast = useCallback((kind: T['kind'], text: string) => {
    const id = Date.now() + Math.random();
    setItems((s) => [...s, { id, kind, text }]);
    setTimeout(() => setItems((s) => s.filter((x) => x.id !== id)), 3500);
  }, []);
  const color = {
    success: 'border-success text-success',
    error: 'border-danger text-danger',
    info: 'border-info text-info',
  };
  return (
    <Ctx.Provider value={{ toast }}>
      {children}
      <div
        className="pointer-events-none fixed right-4 top-4 z-[1100] flex w-80 flex-col gap-2"
        role="status"
        aria-live="polite"
      >
        {items.map((t) => (
          <div
            key={t.id}
            className={`pointer-events-auto flex items-start gap-2 rounded border-l-4 bg-card p-3 shadow-pop ${color[t.kind]}`}
          >
            <Icon
              name={t.kind === 'success' ? 'check' : t.kind === 'error' ? 'alert' : 'info'}
              size={16}
            />
            <span className="text-ink">{t.text}</span>
          </div>
        ))}
      </div>
    </Ctx.Provider>
  );
}
