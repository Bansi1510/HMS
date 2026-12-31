import { apiThunk } from '../../store/helpers';
import { studentService } from '../../service/student.service';

export const admissionAction = apiThunk(
  'student/admissionAction',
  (a: { id: string; kind: string; body: Record<string, unknown> }) =>
    studentService.admissionAction(a.id, a.kind, a.body),
);
