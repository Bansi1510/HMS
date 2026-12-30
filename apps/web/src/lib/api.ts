// Thin fetch client: bearer auth, single-flight refresh-token rotation, uniform errors.
export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: unknown,
  ) {
    super(message);
  }
}
const KEY = 'hms.session';
export interface Session {
  accessToken: string;
  refreshToken: string;
}
export const sessionStore = {
  get(): Session | null {
    try {
      return JSON.parse(localStorage.getItem(KEY) || 'null');
    } catch {
      return null;
    }
  },
  set(s: Session | null) {
    s ? localStorage.setItem(KEY, JSON.stringify(s)) : localStorage.removeItem(KEY);
  },
};
let onLogout: () => void = () => {};
export const setLogoutHandler = (fn: () => void) => {
  onLogout = fn;
};

let refreshing: Promise<Session | null> | null = null;
async function refresh(): Promise<Session | null> {
  const s = sessionStore.get();
  if (!s) return null;
  refreshing ??= fetch('/api/v1/auth/refresh', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ refreshToken: s.refreshToken }),
  })
    .then(async (r) => {
      if (!r.ok) return null;
      const j = await r.json();
      const n = { accessToken: j.data.accessToken, refreshToken: j.data.refreshToken };
      sessionStore.set(n);
      return n;
    })
    .catch(() => null)
    .finally(() => {
      refreshing = null;
    });
  return refreshing;
}

export async function api<T = any>(
  path: string,
  opts: { method?: string; body?: unknown; auth?: boolean } = {},
): Promise<T> {
  const call = (s: Session | null) =>
    fetch('/api/v1' + path, {
      method: opts.method || (opts.body ? 'POST' : 'GET'),
      headers: {
        ...(opts.body ? { 'Content-Type': 'application/json' } : {}),
        ...(s && opts.auth !== false ? { Authorization: `Bearer ${s.accessToken}` } : {}),
      },
      body: opts.body ? JSON.stringify(opts.body) : undefined,
    });
  let res = await call(sessionStore.get());
  if (res.status === 401 && opts.auth !== false && sessionStore.get()) {
    const s = await refresh();
    if (!s) {
      sessionStore.set(null);
      onLogout();
      throw new ApiError(401, 'UNAUTHENTICATED', 'Session expired');
    }
    res = await call(s);
  }
  const json = await res.json().catch(() => null);
  // A lapsed subscription is enforced by the API; send the user where they can fix it.
  if (
    res.status === 402 &&
    String(json?.error?.code).startsWith('SUBSCRIPTION_') &&
    !location.pathname.startsWith('/subscription')
  )
    location.assign('/subscription');
  if (!res.ok)
    throw new ApiError(
      res.status,
      json?.error?.code || 'ERROR',
      json?.error?.message || 'Request failed',
      json?.error?.details,
    );
  return json?.data as T;
}
export const qs = (o: Record<string, unknown>) => {
  const p = new URLSearchParams();
  Object.entries(o).forEach(
    ([k, v]) => v !== undefined && v !== '' && v !== null && p.set(k, String(v)),
  );
  const s = p.toString();
  return s ? `?${s}` : '';
};
