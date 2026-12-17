"use client";

import BreakdownBars from "@/components/owner/BreakdownBars";
import KpiCard from "@/components/owner/KpiCard";
import OwnerPage from "@/components/owner/OwnerPage";
import OwnerTable from "@/components/owner/OwnerTable";
import { FilterChip, FilterSearch, FilterSelect } from "@/components/owner/TableFilters";
import Updated from "@/components/owner/Updated";
import useOwnerData, { ownerUrl } from "@/components/owner/useOwnerData";
import { NAME, PHONE, STATUS } from "@/components/owner/clinic/clinicUi";
import { ErrorState, Panel, Skeleton } from "@/components/ui";
import { STATUS_LABELS } from "@/lib/owner/definitions";
import { compactMoney, formatCount, formatMoney } from "@/lib/owner/format";

const KEYS = ["bucket", "counsellorId", "status", "noPaymentDays", "minPending", "q"];
const COLUMNS = [
  NAME, PHONE, { key: "branch", label: "Branch", sort: true }, { key: "pending", label: "Pending", format: "money", sort: true }, { key: "package", label: "Package", format: "money", sort: true }, { key: "received", label: "Received", format: "money", hidden: true },
  { key: "lastPaymentDate", label: "Last payment", format: "date" }, { key: "daysSincePayment", label: "Days since", format: "count", sort: true }, STATUS, { key: "counsellor", label: "Counsellor" }, { key: "agent", label: "Agent", hidden: true },
];
const WAITING = Array.from({ length: 5 }, (_, i) => ({ key: `wait${i}`, label: "Loading" }));
const bars = (rows) => rows.map((r) => ({ key: r.key, label: r.label, value: r.amount, note: `${formatCount(r.count)} patients`, muted: r.key === "none" || !!r.placeholder }));

function Dues({ filters, setFilters, params }) {
  const extra = Object.fromEntries(KEYS.map((k) => [k, params.get(k) || ""]));
  const F = { branch: filters.branch };
  const { data: d, meta, error, isLoading, refreshing, refresh } = useOwnerData("/api/owner/clinic/dues-ageing", F);
  return (
    <>
      <div className="mb-3 flex items-center justify-between gap-3 text-xs text-gray-500"><span>As of now, whatever the period elsewhere.</span><Updated meta={meta} onRefresh={refresh} busy={refreshing} /></div>
      {error ? <ErrorState description={error.message} onRetry={refresh} /> : (
        <>
          <div className="mb-5 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3 2xl:grid-cols-6">
            <KpiCard definitionId="pendingDues" format="money" value={d?.amount} loading={isLoading} note={d && `${formatCount(d.count)} patients`} href={ownerUrl("/owner/clinic/dues", F)} />
            {(d?.buckets || WAITING).map((b) => <KpiCard key={b.key} label={b.label} info={b.key === "none" ? "No payment is recorded in the active books." : "Days since their last payment."} format="money" value={b.amount} loading={isLoading} note={`${formatCount(b.count)} patients`} href={d && ownerUrl("/owner/clinic/dues", F, { bucket: b.key })} />)}
          </div>
          {isLoading ? <Skeleton className="mb-5 h-72" /> : (
            <div className="mb-5 grid gap-4 xl:grid-cols-3">
              <Panel title="By days since last payment"><BreakdownBars rows={d.count ? bars(d.buckets) : []} emptyText="Nobody owes money" onSelect={(bucket) => setFilters({ bucket })} /></Panel>
              <Panel title="By branch"><BreakdownBars rows={bars(d.byBranch)} emptyText="Nobody owes money" onSelect={(branch) => branch !== "none" && setFilters({ branch })} /></Panel>
              <Panel title="By counsellor"><BreakdownBars rows={bars(d.byCounsellor)} emptyText="Nobody owes money" onSelect={(counsellorId) => setFilters({ counsellorId })} /></Panel>
            </div>
          )}
        </>
      )}
      <OwnerTable id="clinic-dues" views title="Patients who owe money" path="/api/owner/clinic/dues" filters={F} extra={extra} columns={COLUMNS} defaultSort={{ key: "pending", dir: "desc" }} download={{ dataset: "clinic.dues" }} emptyTitle="Nobody owes money with these filters"
        summary={(x) => `${formatCount(x.total)} patients · ${compactMoney(x.amount) || formatMoney(x.amount)} pending`}
        controls={
          <>
            <FilterSearch value={extra.q} onChange={(q) => setFilters({ q })} />
            <FilterSelect label="Last payment" value={extra.bucket} options={(d?.buckets || []).map((b) => ({ value: b.key, label: b.label }))} onChange={(bucket) => setFilters({ bucket })} />
            <FilterSelect label="Counsellor" value={extra.counsellorId} options={(d?.byCounsellor || []).map((r) => ({ value: r.key, label: r.label }))} onChange={(counsellorId) => setFilters({ counsellorId })} />
            <FilterSelect label="Status" value={extra.status} options={["BOOKING_DONE", "SURGERY_BOOKED", "CLOSED"].map((value) => ({ value, label: STATUS_LABELS[value] }))} onChange={(status) => setFilters({ status })} />
            {extra.noPaymentDays && <FilterChip onClear={() => setFilters({ noPaymentDays: "" })}>No payment in {extra.noPaymentDays} days</FilterChip>}
            {extra.minPending && <FilterChip onClear={() => setFilters({ minPending: "" })}>Owes more than {formatMoney(Number(extra.minPending))}</FilterChip>}
          </>
        } />
    </>
  );
}

export default function DuesPage() {
  return <OwnerPage title="Dues" description="Booked patients who still owe part of their package." filterBar={{ period: false, compare: false }}>{(args) => <Dues {...args} />}</OwnerPage>;
}
