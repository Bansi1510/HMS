// A "support session" is a tenant session opened by a Super Admin. The server marks it and audits it; this flag only drives the banner.
const KEY = 'hms.support';
export interface SupportInfo {
  organization: string;
  expiresAt: string;
}
export const supportSession = {
  get(): SupportInfo | null {
    try {
      return JSON.parse(localStorage.getItem(KEY) || 'null');
    } catch {
      return null;
    }
  },
  set(v: SupportInfo | null) {
    v ? localStorage.setItem(KEY, JSON.stringify(v)) : localStorage.removeItem(KEY);
  },
};
