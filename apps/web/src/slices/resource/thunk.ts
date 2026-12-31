import { apiThunk } from '../../store/helpers';
import { resourceService } from '../../service/resource.service';

export const fetchResource = apiThunk(
  'resource/fetch',
  (a: { path: string; params: Record<string, unknown> }) =>
    resourceService.list(a.path, a.params).then((r) => ({ path: a.path, ...r })),
);
export const createResource = apiThunk(
  'resource/create',
  (a: { path: string; body: Record<string, unknown> }) => resourceService.create(a.path, a.body),
);
export const updateResource = apiThunk(
  'resource/update',
  (a: { path: string; id: string; body: Record<string, unknown> }) =>
    resourceService.update(a.path, a.id, a.body),
);
export const deleteResource = apiThunk('resource/delete', (a: { path: string; id: string }) =>
  resourceService.remove(a.path, a.id),
);
