import { ReactNode } from 'react';
import DataGrid, {
  Column,
  ColumnChooser,
  ColumnFixing,
  LoadPanel,
  Paging,
  Scrolling,
  Sorting,
} from 'devextreme-react/data-grid';
import 'devextreme/dist/css/dx.light.css';
import './grid.css';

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
/**
 * The one table used across the app (DevExtreme DataGrid): sortable and resizable columns, column chooser, sticky actions column.
 * Pagination and searching are done by the server and live in the page (Pagination component below the grid), so `paging` is off here.
 */
export function Grid<T extends Record<string, any>>({
  rows,
  columns,
  keyField = 'id',
  loading,
  empty = 'Nothing to show',
  onRowClick,
  label,
}: {
  rows: T[];
  columns: GridColumn<T>[];
  keyField?: string;
  loading?: boolean;
  empty?: string;
  onRowClick?: (row: T) => void;
  label: string;
}) {
  return (
    <div className="hms-grid" role="region" aria-label={label}>
      <DataGrid
        dataSource={rows}
        keyExpr={keyField}
        showBorders={false}
        showRowLines
        showColumnLines={false}
        rowAlternationEnabled
        hoverStateEnabled={!!onRowClick}
        columnAutoWidth
        allowColumnResizing
        columnResizingMode="widget"
        allowColumnReordering
        wordWrapEnabled
        noDataText={empty}
        height="auto"
        onRowClick={onRowClick ? (e) => e.rowType === 'data' && onRowClick(e.data as T) : undefined}
      >
        <Sorting mode="single" />
        <Paging enabled={false} />
        <Scrolling mode="standard" showScrollbar="onHover" />
        <ColumnChooser enabled mode="select" title="Columns" />
        <ColumnFixing enabled />
        <LoadPanel enabled={!!loading} />
        {columns.map((c) => (
          <Column
            key={c.key}
            dataField={c.key}
            caption={c.title}
            alignment={c.align}
            width={c.width}
            minWidth={c.minWidth}
            allowSorting={c.sortable !== false}
            visible={!c.hidden}
            fixed={!!c.fixed}
            fixedPosition={c.fixed}
            dataType={c.dataType}
            allowHiding={c.key !== '_actions'}
            cellRender={c.render ? (cell) => <>{c.render!(cell.data as T)}</> : undefined}
          />
        ))}
      </DataGrid>
    </div>
  );
}
