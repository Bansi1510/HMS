// Hostel facilities and bulk room creation (infrastructure pages).
import { api } from '../lib/api';

export const infrastructureService = {
  hostel: (id: string) => api<any>(`/hostels/${id}`),
  setFacilities: (id: string, facilityIds: string[]) =>
    api(`/hostels/${id}/facilities`, { method: 'PUT', body: { facilityIds } }),
  bulkRooms: (body: Record<string, unknown>) => api<any>('/rooms/bulk', { body }),
};
