import { createSlice } from '@reduxjs/toolkit';
import {
  emptyList,
  loadable,
  onFulfilled,
  onPending,
  onRejected,
  type ListData,
  type Loadable,
} from '../../store/helpers';
import { fetchSalary } from './thunk';

export type SalaryList = ListData & { totals?: { payable: string; paid: string } };
interface State {
  list: Loadable<SalaryList>;
}
const initialState: State = { list: loadable(emptyList() as SalaryList) };
const slice = createSlice({
  name: 'salary',
  initialState,
  reducers: {},
  extraReducers: (b) =>
    b
      .addCase(fetchSalary.pending, (s) => onPending(s.list))
      .addCase(fetchSalary.fulfilled, (s, a) => onFulfilled(s.list, a.payload as SalaryList))
      .addCase(fetchSalary.rejected, (s, a) => onRejected(s.list, a.payload)),
});
export const selectSalary = (s: Record<string, any>) => s.salary.list as Loadable<SalaryList>;
export default slice.reducer;
