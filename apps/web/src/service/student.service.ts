// Admission workflow calls used by pages/students/Students.tsx.
import { api } from '../lib/api';

export const studentService = {
  admissionAction: (id: string, kind: string, body: Record<string, unknown>) =>
    api<any>(`/admissions/${id}/${kind}`, { body }),
};
