"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowUp, Columns3 } from "lucide-react";
import { EmptyState, ErrorState, Modal, Pagination, Panel, Skeleton, buttonClass, table } from "@/components/ui";
import { toSearchParams } from "@/lib/owner/filters";
import { formatValue } from "@/lib/owner/format";
import DownloadButton from "./DownloadButton";
import SavedViews from "./SavedViews";
import useOwnerData from "./useOwnerData";

const NUMERIC = ["money", "count", "percent", "days"];

/*
 * Server-paged table: the route returns { rows, total } for ?page&pageSize&sort&dir.
 * columns: [{ key, label, format?, sort?, render?(row), hidden? }]; the first 4 visible make the phone card.
 * id: remembers the chosen columns. rowHref(row) (null: that row opens nothing) | onRow(row). download: { dataset, extra? } gets
 * the same filters as the table. controls: the table's own filters, shown above the rows.
 * summary(data): a line of text above the rows. totals(data): { <column key>: value }, a total row for every row of the filter.
 * views: saved views (filters in the URL + columns + sort), per person.
 */
export default function OwnerTable({ id, path, filters, extra, title, description, controls, summary, totals, views, columns, defaultSort, rowHref, onRow, download, toolbar, emptyTitle = "Nothing matches these filters", pageSize: initialSize = 25 }) {
  const router = useRouter();
  // The page belongs to one set of filters: any change starts again on page 1.
  const scope = `${toSearchParams(filters)}|${JSON.stringify(extra || {})}`;
  const [at, setAt] = useState({ scope, page: 1 });
  const page = at.scope === scope ? at.page : 1;
  const setPage = (n) => setAt({ scope, page: n });
  const [pageSize, setPageSize] = useState(initialSize);
  const [sort, setSort] = useState(defaultSort || {});
  const [hidden, setHidden] = useState(() => columns.filter((c) => c.hidden).map((c) => c.key));
  const [choosing, setChoosing] = useState(false);
  const storage = `owner:columns:${id}`;

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(storage) || "null");
      if (Array.isArray(saved)) setHidden(saved);
    } catch {}
  }, [storage]);

  const { data, error, isLoading, refresh } = useOwnerData(path, filters, { ...extra, page, pageSize, sort: sort.key ?? extra?.sort, dir: sort.dir });
  const rows = data?.rows || [];
  const shown = columns.filter((c) => !hidden.includes(c.key));
  const sums = totals && data ? totals(data) : null;

  const toggleColumn = (key) => {
    const next = hidden.includes(key) ? hidden.filter((k) => k !== key) : [...hidden, key];
    if (next.length >= columns.length) return;
    setHidden(next);
    try { localStorage.setItem(storage, JSON.stringify(next)); } catch {}
  };
  const sortBy = (c) => {
    setSort((s) => ({ key: c.key, dir: s.key === c.key && s.dir === "desc" ? "asc" : "desc" }));
    setPage(1);
  };
  const hrefOf = (row) => rowHref?.(row) || null;
  const open = (row) => (rowHref ? hrefOf(row) && router.push(hrefOf(row)) : onRow?.(row));
  const cell = (c, row) => (c.render ? c.render(row) : formatValue(row[c.key], c.format));
  const clickable = !!(rowHref || onRow);
  const rowId = (row, i) => `${row.id ?? row._id ?? row.key ?? ""}-${i}`; // + index: rows merged from several sources can never collide

  return (
    <Panel
      flush
      title={title}
      description={description}
      actions={
        <>
          {toolbar}
          {views && <SavedViews table={id} hidden={hidden} sort={sort} onApply={(v) => { setHidden(v.hidden); setSort(v.sort.key ? v.sort : defaultSort || {}); setPage(1); }} />}
          <button type="button" onClick={() => setChoosing(true)} className={buttonClass("secondary", "icon-sm", "hidden md:inline-flex")} aria-label="Choose columns" title="Choose columns"><Columns3 className="w-4 h-4" aria-hidden /></button>
          {download && <DownloadButton dataset={download.dataset} filters={filters} extra={{ ...extra, ...download.extra, ...(hidden.length && { hide: hidden.join(",") }) }} />}
        </>
      }
    >
      {(controls || summary) && (
        <div className="flex flex-col gap-3 border-b border-gray-100 px-4 py-3 sm:px-5">
          {controls && <div className="grid grid-cols-2 gap-2 md:flex md:flex-wrap md:items-center">{controls}</div>}
          {summary && data && <p className="text-[13px] text-gray-500 tabular-nums" aria-live="polite">{summary(data)}</p>}
        </div>
      )}
      {error ? (
        <ErrorState title="Couldn't load this list" description={error.message} onRetry={refresh} />
      ) : isLoading ? (
        <div className="space-y-2 p-5">{Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-8" />)}</div>
      ) : rows.length === 0 ? (
        <EmptyState title={emptyTitle} />
      ) : (
        <>
          <div className={`${table.wrap} hidden md:block max-h-[70vh] overflow-y-auto`}>
            <table className={table.table}>
              <thead className={table.thead}>
                <tr>
                  {shown.map((c) => {
                    const on = sort.key === c.key;
                    const Arrow = sort.dir === "asc" ? ArrowUp : ArrowDown;
                    return (
                      <th key={c.key} scope="col" aria-sort={on ? (sort.dir === "asc" ? "ascending" : "descending") : undefined} className={NUMERIC.includes(c.format) ? table.thNum : table.th}>
                        {c.sort ? (
                          <button type="button" onClick={() => sortBy(c)} className="inline-flex items-center gap-1 hover:text-gray-900">
                            {c.label}{on && <Arrow className="w-3 h-3" aria-hidden />}
                          </button>
                        ) : c.label}
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody className={table.tbody}>
                {rows.map((row, i) => (
                  <tr key={rowId(row, i)} onClick={clickable ? () => open(row) : undefined} className={`${table.tr} ${clickable && (!rowHref || hrefOf(row)) ? "cursor-pointer" : ""}`}>
                    {shown.map((c, n) => (
                      <td key={c.key} className={`${NUMERIC.includes(c.format) ? table.tdNum : table.td} max-w-72 truncate`}>
                        {n === 0 && hrefOf(row) ? <Link href={hrefOf(row)} onClick={(e) => e.stopPropagation()} className="font-medium text-gray-900 hover:underline">{cell(c, row)}</Link> : cell(c, row)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
              {sums && (
                <tfoot className="sticky bottom-0 border-t border-gray-200 bg-gray-50 font-semibold text-gray-900">
                  <tr>{shown.map((c, n) => <td key={c.key} className={NUMERIC.includes(c.format) ? table.tdNum : table.td}>{n === 0 ? "All rows" : sums[c.key] === undefined ? "" : formatValue(sums[c.key], c.format)}</td>)}</tr>
                </tfoot>
              )}
            </table>
          </div>

          <ul className="divide-y divide-gray-100 md:hidden">
            {rows.map((row, i) => {
              const [head, ...others] = shown.slice(0, 4);
              const body = (
                <>
                  <span className="block font-medium text-gray-900">{cell(head, row)}</span>
                  <span className="mt-1.5 grid grid-cols-2 gap-x-4 gap-y-1 text-[13px]">
                    {others.map((c) => (
                      <span key={c.key} className="min-w-0"><span className="block text-xs text-gray-500">{c.label}</span><span className="block truncate text-gray-800">{cell(c, row)}</span></span>
                    ))}
                  </span>
                </>
              );
              return (
                <li key={rowId(row, i)}>
                  {hrefOf(row) ? <Link href={hrefOf(row)} className="block px-4 py-3">{body}</Link>
                    : !rowHref && onRow ? <button type="button" onClick={() => onRow(row)} className="block w-full px-4 py-3 text-left">{body}</button>
                    : <div className="px-4 py-3">{body}</div>}
                </li>
              );
            })}
          </ul>

          <Pagination page={page} pageSize={pageSize} total={data.total ?? rows.length} onPage={setPage} onPageSize={(n) => { setPageSize(n); setPage(1); }} />
        </>
      )}
      {choosing && (
        <Modal title="Columns" size="sm" onClose={() => setChoosing(false)}>
          <div className="grid grid-cols-2 gap-2">
            {columns.map((c) => (
              <label key={c.key} className="flex items-center gap-2 text-sm text-gray-700">
                <input type="checkbox" checked={!hidden.includes(c.key)} onChange={() => toggleColumn(c.key)} className="h-4 w-4 rounded border-gray-300 accent-indigo-600" />{c.label}
              </label>
            ))}
          </div>
        </Modal>
      )}
    </Panel>
  );
}
