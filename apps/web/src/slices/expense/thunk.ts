import { apiThunk } from '../../store/helpers';
import { expenseService } from '../../service/expense.service';

export const approveExpense = apiThunk('expense/approve', (id: string) =>
  expenseService.approve(id),
);
