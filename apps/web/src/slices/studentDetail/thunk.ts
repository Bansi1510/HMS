import { apiThunk } from '../../store/helpers';
import { studentDetailService as svc } from '../../service/studentDetail.service';

export const fetchStudent = apiThunk('studentDetail/fetch', (id: string) => svc.get(id));
export const changeStudentStatus = apiThunk(
  'studentDetail/changeStatus',
  (a: { id: string; status: string; reason: string }) => svc.changeStatus(a.id, a.status, a.reason),
);
export const fetchGuardians = apiThunk('studentDetail/fetchGuardians', (id: string) =>
  svc.guardians(id),
);
export const addGuardian = apiThunk(
  'studentDetail/addGuardian',
  (a: { id: string; body: Record<string, unknown> }) => svc.addGuardian(a.id, a.body),
);
export const setPrimaryGuardian = apiThunk(
  'studentDetail/setPrimaryGuardian',
  (a: { id: string; linkId: string }) => svc.setPrimaryGuardian(a.id, a.linkId),
);
export const unlinkGuardian = apiThunk(
  'studentDetail/unlinkGuardian',
  (a: { id: string; linkId: string }) => svc.unlinkGuardian(a.id, a.linkId),
);
export const fetchStudentDocuments = apiThunk('studentDetail/fetchDocs', (studentId: string) =>
  svc.documents(studentId),
);
export const fetchAllDocuments = apiThunk('studentDetail/fetchAllDocs', (status: string) =>
  svc.allDocuments(status),
);
export const uploadStudentDocument = apiThunk(
  'studentDetail/uploadDoc',
  (a: { studentId: string; docType: string; file: File }) =>
    svc.upload(a.studentId, a.docType, a.file),
);
export const verifyDocument = apiThunk('studentDetail/verifyDoc', (id: string) => svc.verify(id));
export const rejectDocument = apiThunk(
  'studentDetail/rejectDoc',
  (a: { id: string; reason: string }) => svc.reject(a.id, a.reason),
);
export const deleteDocument = apiThunk('studentDetail/deleteDoc', (id: string) => svc.remove(id));
export const fetchDocumentUrl = apiThunk('studentDetail/docUrl', (id: string) => svc.url(id));
