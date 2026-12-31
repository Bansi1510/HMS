import { apiThunk } from '../../store/helpers';
import { catalogueService, type CatalogueKind } from '../../service/catalogue.service';

export const fetchCatalogueTree = apiThunk('catalogue/fetchTree', () => catalogueService.tree());
export const fetchCatalogueAll = apiThunk('catalogue/fetchAll', () => catalogueService.all());
/** Create (no id) or update (id) a group / module / right. */
export const saveCatalogueItem = apiThunk(
  'catalogue/save',
  (a: { kind: CatalogueKind; id?: string; body: Record<string, unknown> }) =>
    a.id ? catalogueService.update(a.kind, a.id, a.body) : catalogueService.create(a.kind, a.body),
);
export const deactivateCatalogueItem = apiThunk(
  'catalogue/deactivate',
  (a: { kind: CatalogueKind; id: string }) => catalogueService.remove(a.kind, a.id),
);
export const reorderCatalogue = apiThunk(
  'catalogue/reorder',
  (a: { kind: CatalogueKind; ids: string[] }) => catalogueService.reorder(a.kind, a.ids),
);
