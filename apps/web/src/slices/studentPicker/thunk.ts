import { apiThunk } from '../../store/helpers';
import { studentPickerService } from '../../service/studentPicker.service';

export const searchStudents = apiThunk(
  'studentPicker/search',
  async (a: { q: string; status: string }) => ({
    ...a,
    rows: (await studentPickerService.search(a.q, a.status)).rows,
  }),
);
