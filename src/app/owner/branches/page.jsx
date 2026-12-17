"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowDown, ArrowUp } from "lucide-react";
import DownloadButton from "@/components/owner/DownloadButton";
import OwnerPage from "@/components/owner/OwnerPage";
import OwnerTabs from "@/components/owner/OwnerTabs";
import Updated from "@/components/owner/Updated";
import useOwnerData, { ownerUrl } from "@/components/owner/useOwnerData";
import { ErrorState, Panel, Skeleton, table } from "@/components/ui";
import { formatCount, formatMoney, formatValue, wholeRupees } from "@/lib/owner/format";

const TABS = [{ value: "all", label: "All" }, { value: "main", label: "Main" }, { value: "collab", label: "Collab" }];
const COLUMNS = [
  ["branch", "Branch"], ["revenue", "Money earned", "money"], ["cashCollected", "Cash collected", "money"], ["expenses", "Expenses (books)", "money"], ["profit", "Profit (books)", "money"],
  ["appointments", "Appointments", "count"], ["consulted", "Came", "count"], ["converted", "Converted", "count"], ["conversionRate", "Conversion", "percent"], ["surgeries", "Surgeries", "count"],
  ["duesPending", "Dues now", "money"], ["activeStaff", "Staff", "count"], ["target", "Money target", "percent"],
];
const valueOf = (r, key) => (key === "target" ? r.targets?.revenue?.achievement : r[key]) ?? null;

// 24 rows at most, loaded once: sorted here, no paging.
function Branches({ filters, setFilters, params }) {
  const group = TABS.some((t) => t.value === params.get("group")) ? params.get("group") : "all";
  const { data, meta, error, isLoading, refreshing, refresh } = useOwnerData("/api/owner/branches", filters);
  const [sort, setSort] = useState({ key: "revenue", dir: "desc" });
  const rows = (data?.rows || []).filter((r) => group === "all" || r.group === group).sort((a, b) => {
    const x = valueOf(a, sort.key), y = valueOf(b, sort.key);
    if (x === y) return a.branch.localeCompare(b.branch);
    if (x === null) return 1; // blanks last
    if (y === null) return -1;
    return (x > y ? 1 : -1) * (sort.dir === "asc" ? 1 : -1);
  });
  const sortBy = (key) => setSort((s) => ({ key, dir: s.key === key && s.dir === "desc" ? "asc" : "desc" }));
  const href = (r) => ownerUrl(`/owner/branches/${encodeURIComponent(r.branch)}`, { ...filters, branch: "All" });

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <OwnerTabs label="Branches" tabs={TABS} value={group} onChange={(v) => setFilters({ group: v === "all" ? "" : v })} />
        <Updated meta={meta} onRefresh={refresh} busy={refreshing} />
      </div>
      <Panel flush title="Branches side by side" description="Money and patients in the period; dues and staff as of now. Expenses and profit are each branch's own lines in the books (Close Book P&L)."
        actions={<DownloadButton dataset="branches.list" filters={filters} extra={{ group }} />}>
        {error ? <ErrorState description={error.message} onRetry={refresh} /> : isLoading ? <Skeleton className="m-4 h-96" /> : (
          <div className={`${table.wrap} max-h-[75vh] overflow-y-auto`}>
            <table className={table.table}>
              <thead className={table.thead}>
                <tr>
                  {COLUMNS.map(([key, label, format]) => {
                    const on = sort.key === key, Arrow = sort.dir === "asc" ? ArrowUp : ArrowDown;
                    return (
                      <th key={key} scope="col" aria-sort={on ? (sort.dir === "asc" ? "ascending" : "descending") : undefined} className={`${format ? table.thNum : table.th} ${key === "branch" ? "sticky left-0 bg-gray-50" : ""}`}>
                        <button type="button" onClick={() => sortBy(key)} className="inline-flex items-center gap-1 hover:text-gray-900">{label}{on && <Arrow className="h-3 w-3" aria-hidden />}</button>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody className={table.tbody}>
                {rows.map((r) => (
                  <tr key={r.branch} className={table.tr}>
                    {COLUMNS.map(([key, , format]) => key === "branch" ? (
                      <td key={key} className={`${table.td} sticky left-0 bg-white`}><Link href={href(r)} className="font-medium text-gray-900 hover:underline">{r.branch}</Link>{r.group === "collab" && <span className="ml-1.5 text-xs text-gray-500">Collab</span>}</td>
                    ) : (
                      <td key={key} className={table.tdNum}>
                        {valueOf(r, key) === null ? "—" : formatValue(wholeRupees(valueOf(r, key), format), format)}
                        {key === "revenue" && (
                          <span className="mt-1 block h-1 rounded-full bg-gray-100" title={`${r.revenueShare ?? 0}% of all money earned`}>
                            <span className="block h-full rounded-full bg-indigo-500" style={{ width: `${r.revenueShare ?? 0}%` }} />
                          </span>
                        )}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
      {data && (data.other.revenue > 0 || data.other.appointments > 0) && (
        <p className="mt-2 text-xs text-gray-500">Not in the table: {formatMoney(Math.round(data.other.revenue))} and {formatCount(data.other.appointments)} appointments with no branch or an unknown one.</p>
      )}
    </>
  );
}

export default function BranchesPage() {
  return (
    <OwnerPage title="Branches" description="Every branch side by side." filterBar={{ branch: false, compare: false }}>
      {(args) => <Branches {...args} />}
    </OwnerPage>
  );
}
