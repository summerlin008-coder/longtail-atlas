import React, { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown, Download } from 'lucide-react';
import { buildCsvDocument } from '../engine/csvExport';

export interface LedgerColumn<T> {
  key: string;
  label: string;
  align?: 'left' | 'right';
  sortValue: (row: T) => string | number | null | undefined;
  render: (row: T, displayedIdx: number) => React.ReactNode;
  csvValue: (row: T, displayedIdx: number) => string | number | null | undefined;
}

interface SortableLedgerProps<T> {
  title: string;
  sampleLabel: string;
  rows: T[];
  rowKey: (row: T) => string;
  columns: Array<LedgerColumn<T>>;
  defaultSortKey: string;
  defaultSortDir?: 'asc' | 'desc';
  searchQuery: string;
  onSearchChange: (q: string) => void;
  searchPlaceholder?: string;
  selectedKey?: string | null;
  onSelectRow: (row: T) => void;
  csvFilename: string;
  provenanceLine: string;
  emptyMessage: string;
}

export function SortableLedger<T>({
  title,
  sampleLabel,
  rows,
  rowKey,
  columns,
  defaultSortKey,
  defaultSortDir = 'desc',
  searchQuery,
  onSearchChange,
  searchPlaceholder = 'Filter by ticker, name, or DEX…',
  selectedKey,
  onSelectRow,
  csvFilename,
  provenanceLine,
  emptyMessage,
}: SortableLedgerProps<T>) {
  const [sortKey, setSortKey] = useState(defaultSortKey);
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>(defaultSortDir);
  const [showAll, setShowAll] = useState(false);

  const sortedRows = useMemo(() => {
    const col = columns.find((c) => c.key === sortKey);
    if (!col) return rows;
    return [...rows].sort((a, b) => {
      const va = col.sortValue(a);
      const vb = col.sortValue(b);
      const aEmpty = va === null || va === undefined || (typeof va === 'number' && !Number.isFinite(va));
      const bEmpty = vb === null || vb === undefined || (typeof vb === 'number' && !Number.isFinite(vb));
      if (aEmpty && bEmpty) return 0;
      if (aEmpty) return 1;
      if (bEmpty) return -1;

      let cmp = 0;
      if (typeof va === 'number' && typeof vb === 'number') {
        cmp = va - vb;
      } else {
        cmp = String(va).localeCompare(String(vb));
      }
      return sortDir === 'asc' ? cmp : -cmp;
    });
  }, [rows, columns, sortKey, sortDir]);

  const visibleRows = showAll ? sortedRows : sortedRows.slice(0, 25);

  const handleSort = (key: string) => {
    if (sortKey === key) {
      setSortDir((d) => (d === 'desc' ? 'asc' : 'desc'));
    } else {
      setSortKey(key);
      const col = columns.find((c) => c.key === key);
      setSortDir(col?.align === 'left' ? 'asc' : 'desc');
    }
  };

  const handleExportCsv = () => {
    const csv = buildCsvDocument({
      provenanceComment: `${title} | ${sampleLabel} | ${provenanceLine} | Data by CoinGecko API`,
      headers: columns.map((c) => c.label),
      rows: sortedRows.map((row, idx) => columns.map((c) => c.csvValue(row, idx))),
    });
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = csvFilename;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <section className="sheet" aria-label={title}>
      <div className="ledger-controls">
        <div className="ledger-title-group">
          <strong style={{ fontSize: '13.5px' }}>{title}</strong>
          <span className="ledger-count-pill tabular">
            Showing {visibleRows.length} of {sortedRows.length} · {sampleLabel}
          </span>
        </div>

        <div className="ledger-actions">
          <input
            type="search"
            className="input-well"
            placeholder={searchPlaceholder}
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            aria-label="Filter ledger rows"
            style={{ width: '200px' }}
          />
          {sortedRows.length > 25 && (
            <button
              type="button"
              className="btn"
              onClick={() => setShowAll((v) => !v)}
            >
              {showAll ? 'Show Top 25' : `Show All (${sortedRows.length})`}
            </button>
          )}
          <button
            type="button"
            className="btn"
            disabled={sortedRows.length === 0}
            onClick={handleExportCsv}
          >
            <Download size={13} />
            Export CSV
          </button>
        </div>
      </div>

      <div className="table-scroll">
        <table className="data-table">
          <thead>
            <tr>
              {columns.map((col) => {
                const isActive = sortKey === col.key;
                const ariaSort = isActive
                  ? sortDir === 'asc'
                    ? 'ascending'
                    : 'descending'
                  : 'none';
                return (
                  <th
                    key={col.key}
                    aria-sort={ariaSort}
                    className={col.align === 'right' ? 'num-right' : undefined}
                  >
                    <button
                      type="button"
                      className={`sort-th-btn ${isActive ? 'active' : ''}`}
                      onClick={() => handleSort(col.key)}
                    >
                      <span>{col.label}</span>
                      {isActive ? (
                        sortDir === 'asc' ? (
                          <ArrowUp size={11} />
                        ) : (
                          <ArrowDown size={11} />
                        )
                      ) : (
                        <ArrowUpDown size={11} className="sort-idle-icon" />
                      )}
                    </button>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody className="tabular">
            {visibleRows.length > 0 ? (
              visibleRows.map((row, idx) => {
                const k = rowKey(row);
                return (
                  <tr
                    key={k}
                    className={selectedKey === k ? 'selected' : ''}
                    onClick={() => onSelectRow(row)}
                  >
                    {columns.map((col) => (
                      <td
                        key={col.key}
                        className={col.align === 'right' ? 'num-right' : undefined}
                      >
                        {col.render(row, idx)}
                      </td>
                    ))}
                  </tr>
                );
              })
            ) : (
              <tr className="empty-row" data-empty="true">
                <td
                  colSpan={columns.length}
                  style={{ textAlign: 'center', color: 'var(--ink-muted)', padding: '22px 12px' }}
                >
                  {emptyMessage}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
