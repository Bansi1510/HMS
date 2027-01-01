import { Children, cloneElement, isValidElement, ReactNode, useMemo } from 'react';
import { Icon } from './Icon';
import CustomStore from 'devextreme/data/custom_store';
import DataGrid, {
  Column,
  ColumnChooser,
  Export,
  FilterPanel,
  FilterRow,
  GroupPanel,
  Grouping,
  HeaderFilter,
  LoadPanel,
  Pager,
  Paging,
  RemoteOperations,
  Scrolling,
  SearchPanel,
  Selection,
  Sorting,
} from 'devextreme-react/data-grid';
import type { ExportingEvent } from 'devextreme/ui/data_grid';
import 'devextreme/dist/css/dx.light.css';
import './grid.css';

// Row-action columns: shown first, sized to their content, never stretched.
const isAct = (c: { key: string; title?: string; fixed?: unknown }) =>
  c.key === '_a' || c.key === '_actions' || c.title === 'Actions' || !!c.fixed;

// Row-action buttons render as icon-only buttons (label kept as tooltip / aria-label).
const ACTION_ICON: Record<string, string> = {
  start: 'play',
  complete: 'check',
  edit: 'edit',
  change: 'edit',
  rename: 'edit',
  delete: 'trash',
  remove: 'trash',
  cancel: 'x',
  reject: 'x',
  decline: 'x',
  close: 'x',
  collect: 'credit-card',
  pay: 'credit-card',
  rent: 'wallet',
  view: 'eye',
  review: 'eye',
  details: 'eye',
  approve: 'check',
  verify: 'check',
  activate: 'check',
  reactivate: 'check',
  accept: 'check',
  deactivate: 'ban',
  block: 'ban',
  suspend: 'pause',
  pause: 'pause',
  resume: 'play',
  refund: 'undo',
  revert: 'undo',
  reverse: 'undo',
  rights: 'key',
  roles: 'shield',
  users: 'users',
  vacate: 'door',
  transfer: 'shuffle',
  forfeit: 'alert',
  extend: 'plus',
  add: 'plus',
  facilities: 'building',
  ledger: 'list',
  print: 'print',
  receipt: 'receipt',
  unlink: 'unlink',
  logout: 'logout',
  'check in': 'login',
  'check out': 'logout',
  'make primary': 'star',
  clone: 'copy',
  copy: 'copy',
  duplicate: 'copy',
  'mock login': 'login',
  'stock in': 'plus',
  'stock out': 'down',
  adjust: 'shuffle',
  receive: 'down',
  history: 'list',
  status: 'shuffle',
  move: 'shuffle',
  enter: 'login',
  'sign out': 'logout',
  revoke: 'ban',
  'mark paid': 'check',
};
const labelOf = (n: ReactNode): string =>
  Children.toArray(n)
    .map((x) => (typeof x === 'string' || typeof x === 'number' ? String(x) : ''))
    .join('')
    .trim();
function iconize(node: ReactNode): ReactNode {
  return Children.map(node, (n) => {
    if (!isValidElement(n)) return n;
    const el = n as React.ReactElement<any>;
    const cls = typeof el.props.className === 'string' ? el.props.className : '';
    const kids = el.props.children;
    if (/\bbtn/.test(cls) && kids != null) {
      const label = labelOf(kids);
      const icon = ACTION_ICON[label.toLowerCase()];
      if (icon)
        return cloneElement(el, {
          title: el.props.title || label,
          'aria-label': el.props['aria-label'] || label,
          className: cls + ' btn-icon',
          children: <Icon name={icon} size={15} />,
        });
      return el;
    }
    // components that take a text `label` prop (e.g. NoteAction): swap the label for an icon
    if (typeof el.props.label === 'string' && ACTION_ICON[el.props.label.toLowerCase()])
      return cloneElement(el, {
        tip: el.props.label,
        label: <Icon name={ACTION_ICON[el.props.label.toLowerCase()]} size={15} />,
      });
    if (kids != null && typeof kids !== 'string') return cloneElement(el, {}, iconize(kids));
    return el;
  });
}

export interface GridColumn<T = any> {
  key: string;
  title: string;
  render?: (row: T) => ReactNode;
  align?: 'left' | 'right' | 'center';
  width?: number | string;
  minWidth?: number;
  sortable?: boolean;
  hidden?: boolean;
  fixed?: 'right';
  dataType?: 'string' | 'number' | 'date' | 'boolean';
}

/** Server-side paging driven through DevExtreme's pager. `rows` is the current page only. */
export interface GridPaging {
  page: number;
  limit: number;
  total: number;
  onPage: (p: number) => void;
  onLimit?: (n: number) => void;
}

/** Excel export of what the grid shows (loaded lazily: exceljs is large). */
async function exportToExcel(e: ExportingEvent, name: string) {
  e.cancel = true;
  const [{ Workbook }, { exportDataGrid }, { saveAs }] = await Promise.all([
    import('exceljs'),
    import('devextreme/excel_exporter'),
    import('file-saver-es'),
  ]);
  const wb = new Workbook();
  const ws = wb.addWorksheet(name.slice(0, 30));
  await exportDataGrid({
    component: e.component,
    worksheet: ws,
    autoFilterEnabled: true,
    selectedRowsOnly: e.component.getSelectedRowKeys().length > 0,
  });
  const buf = await wb.xlsx.writeBuffer();
  saveAs(new Blob([buf], { type: 'application/octet-stream' }), `${name}.xlsx`);
}

/**
 * The one table used across the app (DevExtreme DataGrid), set up like the college ERP grids:
 * bordered cells, "drag a column here to group", row check boxes, per-column filter row + header filters,
 * filter builder ("Create Filter"), Excel export, quick search, column chooser, sticky actions column.
 * Filtering / grouping / search work on the rows loaded on the page; with the paging prop the pager is DevExtreme's own
 * and paging stays on the server.
 */
export function Grid<T extends Record<string, any>>({
  rows,
  columns,
  keyField = 'id',
  loading,
  empty = 'Nothing to show',
  onRowClick,
  label,
  paging,
}: {
  rows: T[];
  columns: GridColumn<T>[];
  keyField?: string;
  loading?: boolean;
  empty?: string;
  onRowClick?: (row: T) => void;
  label: string;
  paging?: GridPaging;
}) {
  const total = paging?.total ?? 0;
  const store = useMemo(
    () =>
      paging
        ? new CustomStore({ key: keyField, load: async () => ({ data: rows, totalCount: total }) })
        : null,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [rows, total, keyField, !!paging],
  );
  const sample = rows[0];
  /** A column is filterable/groupable only when its key is a real field of the row (not a composed cell). */
  const backed = (c: GridColumn<T>) => !!sample && c.key in sample && !c.key.startsWith('_');
  return (
    <div className="hms-grid" role="region" aria-label={label}>
      <DataGrid
        dataSource={store ?? rows}
        keyExpr={keyField}
        showBorders
        showRowLines
        showColumnLines
        rowAlternationEnabled
        hoverStateEnabled
        columnAutoWidth
        allowColumnResizing
        columnResizingMode="widget"
        allowColumnReordering
        noDataText={empty}
        height="auto"
        onExporting={(e) => void exportToExcel(e, label)}
        onRowClick={onRowClick ? (e) => e.rowType === 'data' && onRowClick(e.data as T) : undefined}
      >
        <Sorting mode="multiple" />
        <Paging
          enabled
          pageSize={paging ? paging.limit : undefined}
          defaultPageSize={20}
          pageIndex={paging ? paging.page - 1 : undefined}
          onPageIndexChange={(i: number) => paging && i + 1 !== paging.page && paging.onPage(i + 1)}
          onPageSizeChange={(n: number) => paging?.onLimit?.(n)}
        />
        {paging && (
          <RemoteOperations
            paging
            sorting={false}
            filtering={false}
            grouping={false}
            summary={false}
          />
        )}
        <Pager
          visible
          displayMode="full"
          showPageSizeSelector
          allowedPageSizes={[10, 25, 50, 100]}
          showInfo
          infoText="Page {0} of {1} ({2} items)"
          showNavigationButtons
        />
        <Scrolling
          mode="standard"
          showScrollbar="always"
          useNative={false}
          scrollByThumb
          scrollByContent
        />
        <Selection mode="multiple" showCheckBoxesMode="always" selectAllMode="page" />
        <GroupPanel visible emptyPanelText="Drag a column header here to group by that column" />
        <Grouping autoExpandAll contextMenuEnabled />
        <FilterRow visible applyFilter="auto" />
        <HeaderFilter visible />
        <FilterPanel visible />
        <SearchPanel visible width={220} placeholder="Search…" />
        <Export enabled />
        <ColumnChooser enabled mode="select" title="Columns" />
        <LoadPanel enabled={!!loading} />
        {/* Actions column first (like the college ERP grids); not sticky, so wide tables never overlap it */}
        {[...columns.filter((c) => isAct(c)), ...columns.filter((c) => !isAct(c))].map((c) => {
          const data = backed(c);
          return (
            <Column
              key={c.key}
              dataField={data ? c.key : undefined}
              name={c.key}
              caption={c.title}
              alignment={isAct(c) ? 'left' : c.align}
              width={c.width ?? (isAct(c) ? Math.min(c.minWidth ?? 120, 150) : undefined)}
              minWidth={c.minWidth}
              allowSorting={data && c.sortable !== false}
              allowFiltering={data}
              allowHeaderFiltering={data}
              allowGrouping={data}
              allowSearch={data}
              allowExporting={!c.key.startsWith('_')}
              visible={!c.hidden}
              dataType={c.dataType}
              allowHiding={!c.key.startsWith('_')}
              cellRender={
                c.render
                  ? (cell) => (
                      <>
                        {isAct(c) ? iconize(c.render!(cell.data as T)) : c.render!(cell.data as T)}
                      </>
                    )
                  : undefined
              }
            />
          );
        })}
      </DataGrid>
    </div>
  );
}
