// Super Admin client: separate storage key, endpoints and refresh flow. Never shares tokens with the tenant app.
import { ApiError, type Session } from './api';
const KEY = 'hms.platform.session';
export const platformSession = {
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
export const setPlatformLogoutHandler = (fn: () => void) => {
  onLogout = fn;
};
let refreshing: Promise<Session | null> | null = null;
async function refresh(): Promise<Session | null> {
  const s = platformSession.get();
  if (!s) return null;
  refreshing ??= fetch('/api/v1/platform/auth/refresh', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ refreshToken: s.refreshToken }),
  })
    .then(async (r) => {
      if (!r.ok) return null;
      const j = await r.json();
      const n = { accessToken: j.data.accessToken, refreshToken: j.data.refreshToken };
      platformSession.set(n);
      return n;
    })
    .catch(() => null)
    .finally(() => {
      refreshing = null;
    });
  return refreshing;
}
export async function papi<T = any>(
  path: string,
  opts: { method?: string; body?: unknown; auth?: boolean } = {},
): Promise<T> {
  const call = (s: Session | null) =>
    fetch('/api/v1/platform' + path, {
      method: opts.method || (opts.body ? 'POST' : 'GET'),
      headers: {
        ...(opts.body ? { 'Content-Type': 'application/json' } : {}),
        ...(s && opts.auth !== false ? { Authorization: `Bearer ${s.accessToken}` } : {}),
      },
      body: opts.body ? JSON.stringify(opts.body) : undefined,
    });
  let res = await call(platformSession.get());
  if (res.status === 401 && opts.auth !== false && platformSession.get()) {
    const s = await refresh();
    if (!s) {
      platformSession.set(null);
      onLogout();
      throw new ApiError(401, 'UNAUTHENTICATED', 'Session expired');
    }
    res = await call(s);
  }
  const json = await res.json().catch(() => null);
  if (!res.ok)
    throw new ApiError(
      res.status,
      json?.error?.code || 'ERROR',
      json?.error?.message || 'Request failed',
      json?.error?.details,
    );
  return json?.data as T;
}
