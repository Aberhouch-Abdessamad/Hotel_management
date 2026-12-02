import { useEffect, useState, type ReactNode } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronLeft, ChevronRight, Search } from 'lucide-react';
import type { Paginated } from '../../types/common';
import { EmptyState } from './EmptyState';
import { Skeleton } from './Structure';

export interface Column<T> {
  key: string;
  header: string;
  render: (row: T) => ReactNode;
  sortValue?: (row: T) => string | number;
  className?: string;
  headerClassName?: string;
}

interface DataTableProps<T> {
  columns: Column<T>[];
  rows: T[];
  loading?: boolean;
  emptyIcon?: ReactNode;
  emptyTitle: string;
  emptyDescription?: string;
  rowKey: (row: T) => string | number;
  toolbar?: ReactNode;
  page?: Paginated<T> | null;
  onPageChange?: (page: number) => void;
}

export function DataTable<T>({
  columns,
  rows,
  loading,
  emptyIcon,
  emptyTitle,
  emptyDescription,
  rowKey,
  toolbar,
  page,
  onPageChange,
}: DataTableProps<T>) {
  const [sort, setSort] = useState<{ key: string; dir: 'asc' | 'desc' } | null>(null);

  const sorted = sort
    ? [...rows].sort((a, b) => {
        const col = columns.find((c) => c.key === sort.key);
        if (!col?.sortValue) return 0;
        const av = col.sortValue(a);
        const bv = col.sortValue(b);
        const cmp = typeof av === 'number' && typeof bv === 'number' ? av - bv : String(av).localeCompare(String(bv));
        return sort.dir === 'asc' ? cmp : -cmp;
      })
    : rows;

  if (loading) {
    return (
      <div className="lx-panel overflow-hidden">
        <div className="space-y-px p-0">
          {Array.from({ length: 7 }).map((_, i) => (
            <Skeleton key={i} className="m-3 h-9 rounded-lg" />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {toolbar && <div className="flex flex-wrap items-center gap-2">{toolbar}</div>}
      <div className="lx-panel overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="border-b border-line">
                {columns.map((c) => (
                  <th
                    key={c.key}
                    className={`px-4 py-3 text-left text-xs font-medium text-muted ${c.headerClassName ?? ''}`}
                  >
                    {c.sortValue ? (
                      <button
                        type="button"
                        className="inline-flex items-center gap-1 transition-colors hover:text-ink"
                        onClick={() =>
                          setSort((s) =>
                            s?.key === c.key
                              ? { key: c.key, dir: s.dir === 'asc' ? 'desc' : 'asc' }
                              : { key: c.key, dir: 'asc' },
                          )
                        }
                      >
                        {c.header}
                        {sort?.key !== c.key && <ArrowUpDown size={12} className="opacity-40" />}
                        {sort?.key === c.key && sort.dir === 'asc' && <ArrowUp size={12} />}
                        {sort?.key === c.key && sort.dir === 'desc' && <ArrowDown size={12} />}
                      </button>
                    ) : (
                      c.header
                    )}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {sorted.length === 0 && (
                <tr>
                  <td colSpan={columns.length} className="p-10">
                    <EmptyState icon={emptyIcon} title={emptyTitle} description={emptyDescription} />
                  </td>
                </tr>
              )}
              {sorted.map((row) => (
                <tr key={rowKey(row)} className="border-b border-line/60 last:border-0 hover:bg-raised/60">
                  {columns.map((c) => (
                    <td key={c.key} className={`px-4 py-3 align-middle text-ink ${c.className ?? ''}`}>
                      {c.render(row)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {page && page.meta && page.meta.last_page > 1 && onPageChange && (
        <div className="flex items-center justify-between">
          <p className="text-xs text-subtle">
            Showing page {page.meta.current_page} of {page.meta.last_page} · {page.meta.total} total
          </p>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              aria-label="Previous page"
              disabled={!page.meta.current_page || page.meta.current_page <= 1}
              onClick={() => onPageChange(page.meta!.current_page - 1)}
              className="rounded-md border border-line bg-surface p-1.5 text-muted transition-colors hover:bg-raised hover:text-ink disabled:opacity-40"
            >
              <ChevronLeft size={14} />
            </button>
            <button
              type="button"
              aria-label="Next page"
              disabled={page.meta.current_page >= page.meta.last_page}
              onClick={() => onPageChange(page.meta!.current_page + 1)}
              className="rounded-md border border-line bg-surface p-1.5 text-muted transition-colors hover:bg-raised hover:text-ink disabled:opacity-40"
            >
              <ChevronRight size={14} />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/** Debounced search box used across table toolbars. */
export function SearchBox({
  value,
  onChange,
  placeholder,
  className = '',
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  className?: string;
}) {
  const [local, setLocal] = useState(value);

  useEffect(() => setLocal(value), [value]);

  useEffect(() => {
    const t = window.setTimeout(() => {
      if (local !== value) onChange(local);
    }, 350);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [local]);

  return (
    <div className={`relative ${className}`}>
      <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-subtle" />
      <input
        type="search"
        className="lx-input pl-9"
        placeholder={placeholder ?? 'Search…'}
        value={local}
        onChange={(e) => setLocal(e.target.value)}
      />
    </div>
  );
}
