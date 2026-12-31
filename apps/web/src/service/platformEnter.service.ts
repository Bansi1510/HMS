// Mock login / login-as: opens the organization in the main app. Writes the tenant session and the support banner flag.
import { papi } from '../lib/platformApi';
import { sessionStore } from '../lib/api';
import { supportSession } from '../lib/support';

export const platformEnterService = {
  async enter(orgId: string, userId?: string) {
    const d = await papi<any>(`/organizations/${orgId}/enter`, {
      body: userId ? { userId } : {},
    });
    sessionStore.set({ accessToken: d.accessToken, refreshToken: d.refreshToken });
    supportSession.set({ organization: d.organization.name, expiresAt: d.expiresAt });
    return { organization: d.organization.name as string };
  },
};
