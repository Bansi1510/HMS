import { createSlice } from '@reduxjs/toolkit';
import { loadable, onFulfilled, onPending, onRejected, type Loadable } from '../../store/helpers';
import { fetchAllDocuments, fetchGuardians, fetchStudent, fetchStudentDocuments } from './thunk';

// data stays null until the first response so components can tell "first load" from "refresh".
interface State {
  student: Loadable<any>;
  guardians: Loadable<any[] | null>;
  docs: Loadable<{ rows: any[] } | null>;
  allDocs: Loadable<{ rows: any[] } | null>;
}
const initialState: State = {
  student: loadable(null),
  guardians: loadable(null),
  docs: loadable(null),
  allDocs: loadable(null),
};
const slice = createSlice({
  name: 'studentDetail',
  initialState,
  reducers: {},
  extraReducers: (b) =>
    b
      .addCase(fetchStudent.pending, (s, a) => {
        if (s.student.data?.id !== a.meta.arg) {
          s.student.data = null;
          s.guardians = loadable(null);
          s.docs = loadable(null);
        }
        onPending(s.student);
      })
      .addCase(fetchStudent.fulfilled, (s, a) => onFulfilled(s.student, a.payload))
      .addCase(fetchStudent.rejected, (s, a) => onRejected(s.student, a.payload))
      .addCase(fetchGuardians.pending, (s) => onPending(s.guardians))
      .addCase(fetchGuardians.fulfilled, (s, a) => onFulfilled(s.guardians, a.payload))
      .addCase(fetchGuardians.rejected, (s, a) => onRejected(s.guardians, a.payload))
      .addCase(fetchStudentDocuments.pending, (s) => onPending(s.docs))
      .addCase(fetchStudentDocuments.fulfilled, (s, a) => onFulfilled(s.docs, a.payload))
      .addCase(fetchStudentDocuments.rejected, (s, a) => onRejected(s.docs, a.payload))
      .addCase(fetchAllDocuments.pending, (s) => onPending(s.allDocs))
      .addCase(fetchAllDocuments.fulfilled, (s, a) => onFulfilled(s.allDocs, a.payload))
      .addCase(fetchAllDocuments.rejected, (s, a) => onRejected(s.allDocs, a.payload)),
});
type Root = Record<string, any>;
export const selectStudent = (s: Root) => s.studentDetail.student as Loadable<any>;
export const selectGuardians = (s: Root) => s.studentDetail.guardians as Loadable<any[] | null>;
export const selectStudentDocs = (s: Root) =>
  s.studentDetail.docs as Loadable<{ rows: any[] } | null>;
export const selectAllDocs = (s: Root) =>
  s.studentDetail.allDocs as Loadable<{ rows: any[] } | null>;
export default slice.reducer;
