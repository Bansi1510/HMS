import { apiThunk } from '../../store/helpers';
import { salaryService } from '../../service/salary.service';

type Q = Record<string, unknown>;
export const fetchSalary = apiThunk('salary/fetchAll', (q: Q) => salaryService.list(q));
export const generateSalary = apiThunk('salary/generate', (body: Q) =>
  salaryService.generate(body),
);
export const updateSalary = apiThunk('salary/update', (a: { id: string; body: Q }) =>
  salaryService.update(a),
);
export const approveSalary = apiThunk('salary/approve', (id: string) => salaryService.approve(id));
export const paySalary = apiThunk('salary/pay', (a: { id: string; body: Q }) =>
  salaryService.pay(a),
);
