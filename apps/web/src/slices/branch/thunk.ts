import { apiThunk } from '../../store/helpers';
import { branchService, type BranchQuery } from '../../service/branch.service';

export const fetchBranches = apiThunk('branch/fetchAll', (q: BranchQuery) => branchService.list(q));
export const saveBranch = apiThunk(
  'branch/save',
  (a: { id?: string; body: Record<string, unknown> }) =>
    a.id ? branchService.update(a.id, a.body) : branchService.create(a.body),
);
export const deleteBranch = apiThunk('branch/delete', (id: string) => branchService.remove(id));
