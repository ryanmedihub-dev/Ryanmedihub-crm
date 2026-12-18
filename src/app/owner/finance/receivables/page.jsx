"use client";

import KpiCard, { KpiGrid } from "@/components/owner/KpiCard";
import OwnerPage from "@/components/owner/OwnerPage";
import OwnerTable from "@/components/owner/OwnerTable";
import { FilterSearch, FilterSelect } from "@/components/owner/TableFilters";
import useOwnerData from "@/components/owner/useOwnerData";
import { AGEING_OPTIONS, AgeingTiles, DocStatus, receivableHref, rupees } from "@/components/owner/finance/financeUi";
import { formatCount, formatDays } from "@/lib/owner/format";

const KEYS = ["status", "ageing", "purpose", "q"];
const STATUSES = [{ value: "overdue", label: "Overdue" }, { value: "done", label: "Fully received" }, { value: "cancelled", label: "Cancelled" }, { value: "all", label: "All" }];
const label = (v) => String(v || "").replace(/_/g, " ").toLowerCase().replace(/^./, (c) => c.toUpperCase());
const COLUMNS = [
  { key: "payer", label: "Owed by" }, { key: "purpose", label: "Purpose", render: (r) => label(r.purpose) }, { key: "category", label: "Category" }, { key: "subType", label: "Sub-type", hidden: true },
  { key: "period", label: "Period", hidden: true }, { key: "branch", label: "Branch" }, { key: "createdAt", label: "Raised on", format: "date", sort: true },
  { key: "raised", label: "Raised", format: "money", sort: true }, { key: "received", label: "Received", format: "money" }, { key: "pending", label: "Pending", format: "money", sort: true },
  { key: "dueDate", label: "Due", format: "date", sort: true }, { key: "daysOverdue", label: "Overdue", sort: true, render: (r) => (r.daysOverdue > 0 ? formatDays(r.daysOverdue) : "") },
  { key: "status", label: "Status", render: (r) => <DocStatus status={r.status} /> },
];

function Receivables({ filters, setFilters, params }) {
  const own = Object.fromEntries(KEYS.map((k) => [k, params.get(k) || ""]));
  const extra = { ...own, status: own.status || "open" };
  const s = useOwnerData("/api/owner/finance/receivables/list", filters, { ...extra, ageing: "", pageSize: 1 }); // tiles: the status / purpose filter, every age
  const d = s.data;
  return (
    <>
      <KpiGrid className="mb-4">
        <KpiCard label="Pending" info="Still to receive on the open receivables matching the filters. Net: receivables received in excess subtracted, as the admin Assets page shows it." format="money" value={d?.totals.pending} loading={!d} note={d ? `${formatCount(d.total)} receivables${Math.abs(d.totals.net - d.totals.pending) >= 1 ? ` · net ${rupees(d.totals.net)}` : ""}` : undefined} />
        <KpiCard label="Raised" format="money" value={d?.totals.raised} loading={!d} />
        <KpiCard label="Received" format="money" value={d?.totals.done} loading={!d} />
        <KpiCard label="Over 90 days" format="money" goodWhen="down" value={d ? d.ageing.find((a) => a._id === "90+")?.totalPending || 0 : undefined} loading={!d} />
      </KpiGrid>
      {d && <AgeingTiles ageing={d.ageing} value={own.ageing} onPick={(ageing) => setFilters({ ageing })} />}
      <OwnerTable id="finance-receivables" views title="Receivables" path="/api/owner/finance/receivables/list" filters={filters} extra={extra} columns={COLUMNS} defaultSort={{ key: "pending", dir: "desc" }}
        rowHref={(r) => receivableHref(r.id)} download={{ dataset: "finance.receivables" }} summary={(x) => `${formatCount(x.total)} receivables · ${rupees(x.totals.pending)} pending`}
        totals={(x) => ({ raised: x.totals.raised, received: x.totals.done, pending: x.totals.pending })} emptyTitle="Nothing owed matches"
        controls={<>
          <FilterSearch value={own.q} onChange={(q) => setFilters({ q })} placeholder="Payer, category or remark" />
          <FilterSelect label="Status" allLabel="Pending" value={own.status} options={STATUSES} onChange={(status) => setFilters({ status })} />
          <FilterSelect label="Age" value={own.ageing} options={AGEING_OPTIONS} onChange={(ageing) => setFilters({ ageing })} />
          <FilterSelect label="Purpose" value={own.purpose} options={(d?.purposes || []).map((p) => ({ value: p, label: label(p) }))} onChange={(purpose) => setFilters({ purpose })} className="md:w-48" />
        </>} />
    </>
  );
}

export default function ReceivablesPage() {
  return <OwnerPage title="Receivables" description="Money owed to the business, how old it is and who owes it." filterBar={{ period: false, compare: false }}>{(args) => <Receivables {...args} />}</OwnerPage>;
}
