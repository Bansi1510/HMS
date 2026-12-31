// Student profile, guardians and documents (pages/students/StudentDetail.tsx).
import { api, qs } from '../lib/api';
import { uploadSigned } from '../lib/upload';

export const studentDetailService = {
  get: (id: string) => api<any>(`/students/${id}`),
  changeStatus: (id: string, status: string, reason: string) =>
    api(`/students/${id}/status`, { body: { status, reason } }),
  guardians: (id: string) => api<any[]>(`/students/${id}/guardians`),
  addGuardian: (id: string, body: Record<string, unknown>) =>
    api(`/students/${id}/guardians`, { body }),
  setPrimaryGuardian: (id: string, linkId: string) =>
    api(`/students/${id}/guardians/${linkId}`, { method: 'PATCH', body: { isPrimary: true } }),
  unlinkGuardian: (id: string, linkId: string) =>
    api(`/students/${id}/guardians/${linkId}`, { method: 'DELETE' }),
  documents: (studentId: string) =>
    api<{ rows: any[] }>(`/student-documents${qs({ studentId, limit: 100 })}`),
  allDocuments: (status: string) =>
    api<{ rows: any[] }>(`/student-documents${qs({ limit: 100, status })}`),
  upload: async (studentId: string, docType: string, file: File) => {
    const sig = await api<any>('/student-documents/signature', { body: { studentId } });
    const upload = await uploadSigned(sig, file);
    return api('/student-documents', { body: { studentId, docType, upload } });
  },
  verify: (id: string) => api(`/student-documents/${id}/verify`, { body: {} }),
  reject: (id: string, reason: string) =>
    api(`/student-documents/${id}/reject`, { body: { reason } }),
  remove: (id: string) => api(`/student-documents/${id}`, { method: 'DELETE' }),
  url: (id: string) => api<{ url: string }>(`/student-documents/${id}/url`),
};
