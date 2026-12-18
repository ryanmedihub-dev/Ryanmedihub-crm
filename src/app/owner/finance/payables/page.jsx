"use client";

import KpiCard, { KpiGrid } from "@/components/owner/KpiCard";
import OwnerPage from "@/components/owner/OwnerPage";
import OwnerTable from "@/components/owner/OwnerTable";
import OwnerTabs from "@/components/owner/OwnerTabs";
import { FilterSearch, FilterSelect } from "@/components/owner/TableFilters";
import useOwnerData from "@/components/owner/useOwnerData";
import { AGEING_OPTIONS, AgeingTiles, DocStatus, payableHref, rupees } from "@/components/owner/finance/financeUi";
import { formatCount, formatDays } from "@/lib/owner/format";

const KEYS = ["group", "status", "ageing", "category", "q"];
const GROUPS = [{ value: "", label: "All" }, { value: "rent", label: "Rent & utilities" }, { value: "employees", label: "Employees" }, { value: "other", label: "Vendors & other" }];
const STATUSES = [{ value: "overdue", label: "Overdue" }, { value: "done", label: "Fully paid" }, { value: "cancelled", label: "Cancelled" }, { value: "all", label: "All" }];
const label = (v) => String(v || "").replace(/_/g, " ").toLowerCase().replace(/^./, (c) => c.toUpperCase());
const COLUMNS = [
  { key: "payee", label: "Owed to" }, { key: "purpose", label: "Purpose", render: (r) => label(r.purpose) }, { key: "category", label: "Category", render: (r) => [r.category, r.subType].filter(Boolean).join(" · ") },
  { key: "period", label: "Period", hidden: true }, { key: "branch", label: "Branch" }, { key: "createdAt", label: "Raised on", format: "date", sort: true, hidden: true },
  { key: "raised", label: "Raised", format: "money", sort: true }, { key: "paid", label: "Paid", format: "money" }, { key: "pending", label: "Pending", format: "money", sort: true },
  { key: "dueDate", label: "Due", format: "date", sort: true }, { key: "daysOverdue", label: "Overdue", sort: true, render: (r) => (r.daysOverdue > 0 ? formatDays(r.daysOverdue) : "") },
  { key: "status", label: "Status", render: (r) => <DocStatus status={r.status} /> }, { key: "tax", label: "GST / TDS", hidden: true },
];

function Payables({ filters, setFilters, params }) {
  const own = Object.fromEntries(KEYS.map((k) => [k, params.get(k) || ""]));
  const extra = { ...own, status: own.status || "open" };
  const s = useOwnerData("/api/owner/finance/payables/list", filters, { ...extra, ageing: "", pageSize: 1 });
  const d = s.data;
  return (
    <>
      <OwnerTabs label="Group" tabs={GROUPS} value={own.group} onChange={(group) => setFilters({ group })} className="mb-4 max-w-full overflow-x-auto" />
      <KpiGrid className="mb-4">
        <KpiCard label="Pending" info="Still to pay on the open bills matching the filters. Net: bills paid in excess subtracted, as the admin Liabilities page shows it." format="money" goodWhen="down" value={d?.totals.pending} loading={!d} note={d ? `${formatCount(d.total)} payables${Math.abs(d.totals.net - d.totals.pending) >= 1 ? ` · net ${rupees(d.totals.net)}` : ""}` : undefined} />
        <KpiCard label="Raised" format="money" value={d?.totals.raised} loading={!d} />
        <KpiCard label="Paid" format="money" value={d?.totals.done} loading={!d} />
        <KpiCard label="Overdue" info="Pending past the due date." format="money" goodWhen="down" value={d ? d.ageing.filter((a) => a._id !== "current").reduce((t, a) => t + a.totalPending, 0) : undefined} loading={!d} />
      </KpiGrid>
      {d && <AgeingTiles ageing={d.ageing} value={own.ageing} onPick={(ageing) => setFilters({ ageing })} />}
      <OwnerTable id="finance-payables" views title="Payables" path="/api/owner/finance/payables/list" filters={filters} extra={extra} columns={COLUMNS} defaultSort={{ key: "dueDate", dir: "asc" }}
        rowHref={(r) => payableHref(r.id)} download={{ dataset: "finance.payables" }} summary={(x) => `${formatCount(x.total)} payables · ${rupees(x.totals.pending)} pending`}
        totals={(x) => ({ raised: x.totals.raised, paid: x.totals.done, pending: x.totals.pending })} emptyTitle="Nothing owed matches"
        controls={<>
          <FilterSearch value={own.q} onChange={(q) => setFilters({ q })} placeholder="Payee, category or remark" />
          <FilterSelect label="Status" allLabel="Pending" value={own.status} options={STATUSES} onChange={(status) => setFilters({ status })} />
          <FilterSelect label="Age" value={own.ageing} options={AGEING_OPTIONS} onChange={(ageing) => setFilters({ ageing })} />
          <FilterSelect label="Category" value={own.category} options={d?.categories || []} onChange={(category) => setFilters({ category })} className="md:w-48" />
        </>} />
    </>
  );
}

export default function PayablesPage() {
  return <OwnerPage title="Payables" description="Money the business owes: rent, salaries, vendors and others, with due dates." filterBar={{ period: false, compare: false }}>{(args) => <Payables {...args} />}</OwnerPage>;
}
