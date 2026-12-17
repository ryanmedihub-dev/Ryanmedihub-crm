"use client";

import Link from "next/link";
import { useState } from "react";
import BreakdownBars from "@/components/owner/BreakdownBars";
import InfoTip from "@/components/owner/InfoTip";
import KpiCard, { KpiGrid } from "@/components/owner/KpiCard";
import OwnerPage from "@/components/owner/OwnerPage";
import OwnerTable from "@/components/owner/OwnerTable";
import OwnerTabs from "@/components/owner/OwnerTabs";
import { FilterChip, FilterSearch, FilterSelect, employeeOptions } from "@/components/owner/TableFilters";
import TrendChart from "@/components/owner/TrendChart";
import Updated from "@/components/owner/Updated";
import useOwnerData from "@/components/owner/useOwnerData";
import { EmptyState, ErrorState, Panel, Skeleton } from "@/components/ui";
import { DEFINITIONS, DIRECT_KEY, FINANCED_METHODS } from "@/lib/owner/definitions";
import { formatCount, formatMoney, formatPercent, formatBucket } from "@/lib/owner/format";
import { autoGroup, bucketPeriod, previousPeriod } from "@/lib/owner/periods";

const CATEGORIES = [["TRANSPLANT", "Transplant"], ["SERVICE", "PRP / GFC & services"], ["MEDICINE", "Medicine"]];
const TABS = [
  { value: "agent", label: "By agent", tip: "byAgent" },
  { value: "counsellor", label: "By counsellor", tip: "byCounsellor" },
  { value: "branch", label: "By branch" },
  { value: "procedure", label: "By procedure" },
  { value: "method", label: "By payment method" },
  { value: "account", label: "By account" },
];
// The table's own filters, kept in the URL.
const KEYS = ["category", "procedure", "method", "account", "agentId", "counsellorId", "discounted", "q"];

const COLUMNS = [
  { key: "date", label: "Date", format: "date", sort: true },
  { key: "patient", label: "Patient", render: (r) => (r.patientId ? <Link href={`/owner/clinic/patients/${r.patientId}`} className="font-medium text-gray-900 hover:underline">{r.patient}</Link> : <>{r.patient || "—"} <span className="text-xs text-gray-400">walk-in</span></>) },
  { key: "phone", label: "Phone", hidden: true },
  { key: "branch", label: "Branch" },
  { key: "category", label: "Category", hidden: true },
  { key: "procedure", label: "Procedure" },
  { key: "amount", label: "Amount", format: "money", sort: true },
  { key: "discount", label: "Discount", format: "money", sort: true, hidden: true },
  { key: "method", label: "Method" },
  { key: "account", label: "Account", hidden: true },
  { key: "agent", label: "Agent" },
  { key: "counsellor", label: "Counsellor", hidden: true },
  { key: "enteredBy", label: "Entered by", hidden: true },
  { key: "remarks", label: "Remarks", hidden: true },
];
const toTable = () => document.getElementById("payments")?.scrollIntoView({ behavior: "smooth", block: "start" });

function Trend({ filters, onSelect }) {
  const group = autoGroup(filters);
  const before = { ...filters, preset: "custom", ...previousPeriod(filters) };
  const now = useOwnerData("/api/owner/sales/by-group", filters, { groupBy: group });
  const prev = useOwnerData(filters.compare ? "/api/owner/sales/by-group" : null, before, { groupBy: group });
  const data = (now.data?.rows || []).map((r, i) => ({ bucket: r.key, revenue: r.revenue, before: prev.data?.rows[i]?.revenue }));
  const series = [{ key: "revenue", label: "Money earned" }, ...(filters.compare ? [{ key: "before", label: "Period before", type: "line", dashed: true }] : [])];
  return (
    <Panel className="lg:col-span-2" title={`Money earned per ${group}`} description={`Click a ${group} to see its payments`}>
      {now.error ? <ErrorState description={now.error.message} onRetry={now.refresh} />
        : now.isLoading ? <Skeleton className="h-64" />
        : <TrendChart data={data} series={series} group={group} onSelect={(b) => onSelect(bucketPeriod(b, group, filters))} label={`Money earned per ${group}`} />}
    </Panel>
  );
}

function BestDays({ filters, onSelect }) {
  const best = useOwnerData("/api/owner/sales/top-days", filters, { order: "best", limit: 5 });
  const worst = useOwnerData("/api/owner/sales/top-days", filters, { order: "worst", limit: 1 });
  const Day = ({ d, n }) => (
    <li>
      <button type="button" onClick={() => onSelect({ from: d.date, to: d.date })} className="flex w-full items-baseline justify-between gap-3 rounded-lg px-2 py-1.5 text-left text-[13px] hover:bg-gray-50">
        <span className="text-gray-700">{n && <span className="mr-2 inline-block w-3 tabular-nums text-gray-400">{n}</span>}{formatBucket(d.date)}</span>
        <span className="font-medium tabular-nums text-gray-900">{formatMoney(Math.round(d.revenue))}</span>
      </button>
    </li>
  );
  return (
    <Panel title="Best days">
      {best.error ? <ErrorState description={best.error.message} onRetry={best.refresh} />
        : best.isLoading ? <Skeleton className="h-48" />
        : !best.data.rows.length ? <EmptyState title="Nothing in this period" className="py-8" />
        : (
          <>
            <ol className="-mx-2">{best.data.rows.map((d, i) => <Day key={d.date} d={d} n={i + 1} />)}</ol>
            {worst.data?.rows[0] && best.data.rows.length > 1 && (
              <div className="mt-3 border-t border-gray-100 pt-3">
                <p className="text-xs text-gray-500">Lowest day</p>
                <ul className="-mx-2"><Day d={worst.data.rows[0]} /></ul>
              </div>
            )}
          </>
        )}
    </Panel>
  );
}

function Breakdown({ filters, onPick }) {
  const [tab, setTab] = useState("agent");
  const { data, error, isLoading, refresh } = useOwnerData("/api/owner/sales/by-group", filters, { groupBy: tab });
  const person = tab === "agent" || tab === "counsellor";
  const note = (r) => `${formatCount(r.payments)} payments${r.patients ? ` · ${formatCount(r.patients)} patients` : ""}`;
  const financed = (r) => tab === "method" && FINANCED_METHODS.includes(r.key);
  const rows = (data?.rows || []).map((r) => ({ key: r.key, label: r.label, tag: financed(r) ? "finance" : undefined, value: r.revenue, note: note(r), ...(person && { href: `/owner/people/staff/${r.key}?tab=sales` }) }));
  // Below the ranked agents: direct-clinic patients (own colour), then unattributed.
  if (data?.direct?.payments) rows.push({ key: DIRECT_KEY, label: DEFINITIONS.directClinic.label, value: data.direct.revenue, note: note(data.direct), muted: "bg-amber-400" });
  if (data?.unattributed?.payments) rows.push({ key: "none", label: "Unattributed", value: data.unattributed.revenue, note: note(data.unattributed), muted: true });
  const current = TABS.find((t) => t.value === tab);

  return (
    <Panel className="relative mb-4" title="Where the money came from" actions={current.tip && <InfoTip id={current.tip} />}>
      <OwnerTabs label="Split by" tabs={TABS} value={tab} onChange={setTab} className="mb-4" />
      {error ? <ErrorState description={error.message} onRetry={refresh} />
        : isLoading ? <Skeleton className="h-64" />
        : <BreakdownBars rows={rows} total={data.totals.revenue} onSelect={(key) => onPick(person ? `${tab}Id` : tab, key)} />}
      {person && data?.direct?.payments > 0 && <p className="mt-3 px-2 text-xs text-gray-500">{DEFINITIONS.directClinic.label}: {DEFINITIONS.directClinic.short}</p>}
      {person && data?.unattributed?.payments > 0 && <p className="mt-1 px-2 text-xs text-gray-500">Unattributed: payments from walk-ins, or from patients with no {tab} recorded.</p>}
    </Panel>
  );
}

function Sales({ filters, setFilters, params }) {
  const kpis = useOwnerData("/api/owner/sales/kpis", filters);
  const { data: options } = useOwnerData("/api/owner/options");
  const [only, setOnly] = useState(null); // a day or week picked in the chart
  const own = Object.fromEntries(KEYS.map((k) => [k, params.get(k) || ""]));
  const k = kpis.data;
  const before = (key) => (filters.compare ? k?.previous[key] : undefined);

  const pick = (key, value) => {
    if (key === "branch") setFilters({ branch: value });
    else setFilters({ [key]: value });
    toTable();
  };
  const pickDays = (period) => { setOnly({ ...period, of: `${filters.from}|${filters.to}` }); toTable(); };
  const days = only?.of === `${filters.from}|${filters.to}` ? only : null;
  const tableFilters = days ? { ...filters, preset: "custom", from: days.from, to: days.to } : filters;
  const card = (id, format, extra) => (
    <KpiCard definitionId={id} format={format} value={k?.[id]} previous={before(id)} loading={kpis.isLoading} href="#payments" target={{ filters, metric: id }} {...extra} />
  );
  const withDiscount = new URLSearchParams(params);
  withDiscount.set("discounted", "1");

  return (
    <>
      <div className="mb-3 flex justify-end"><Updated meta={kpis.meta} onRefresh={kpis.refresh} busy={kpis.refreshing} /></div>
      {kpis.error ? <Panel className="mb-4"><ErrorState description={kpis.error.message} onRetry={kpis.refresh} /></Panel> : (
        <>
          <KpiGrid className="mb-4 xl:grid-cols-5">
            {card("revenue", "money")}
            {card("cashCollected", "money", { note: k?.throughFinance ? `+ ${formatMoney(Math.round(k.throughFinance))} through Bajaj/Fibe` : undefined })}
            {card("payments", "count")}
            {card("avgPerPayingPatient", "money")}
            {card("discountGiven", "money", { goodWhen: "down", href: `?${withDiscount}#payments` })}
          </KpiGrid>
          <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-3 sm:gap-4">
            {CATEGORIES.map(([key, label]) => (
              <button key={key} type="button" onClick={() => pick("category", key)} className="flex items-baseline justify-between gap-3 rounded-xl border border-gray-200 bg-white px-4 py-3 text-left hover:border-gray-300 hover:bg-gray-50/50 sm:px-5">
                <span className="text-[13px] text-gray-600">{label}</span>
                {k ? (
                  <span className="tabular-nums text-sm font-semibold text-gray-900">
                    {formatMoney(Math.round(k.byCategory[key]))}
                    <span className="ml-2 text-xs font-normal text-gray-500">{k.revenue ? formatPercent((k.byCategory[key] / k.revenue) * 100) : "—"}</span>
                  </span>
                ) : <Skeleton className="h-5 w-24" />}
              </button>
            ))}
          </div>
        </>
      )}

      <div className="mb-4 grid gap-4 lg:grid-cols-3">
        <Trend filters={filters} onSelect={pickDays} />
        <BestDays filters={filters} onSelect={pickDays} />
      </div>
      <Breakdown filters={filters} onPick={pick} />

      <div id="payments" className="scroll-mt-20">
        <OwnerTable
          id="sales"
          title="Payments"
          path="/api/owner/sales/list"
          filters={tableFilters}
          extra={own}
          defaultSort={{ key: "date", dir: "desc" }}
          columns={COLUMNS}
          download={{ dataset: "sales.transactions" }}
          emptyTitle="No payments match these filters"
          summary={(d) => `${formatCount(d.total)} payments · ${formatMoney(d.totalAmount)}`}
          controls={
            <>
              {days && <FilterChip onClear={() => setOnly(null)}>{days.from === days.to ? formatBucket(days.from) : `${formatBucket(days.from)} – ${formatBucket(days.to)}`}</FilterChip>}
              {own.discounted && <FilterChip onClear={() => setFilters({ discounted: "" })}>With a discount</FilterChip>}
              <FilterSearch value={own.q} onChange={(q) => setFilters({ q })} />
              <FilterSelect label="Category" value={own.category} options={CATEGORIES.map(([value, label]) => ({ value, label }))} onChange={(category) => setFilters({ category })} />
              <FilterSelect label="Procedure" value={own.procedure} options={options?.procedures} onChange={(procedure) => setFilters({ procedure })} />
              <FilterSelect label="Method" value={own.method} options={options?.methods} onChange={(method) => setFilters({ method })} />
              <FilterSelect label="Account" value={own.account} options={[{ value: "none", label: "Non-cash" }, ...(options?.accounts || [])]} onChange={(account) => setFilters({ account })} />
              <FilterSelect label="Agent" value={own.agentId} options={employeeOptions(options?.employees, "No agent recorded")} onChange={(agentId) => setFilters({ agentId })} />
              <FilterSelect label="Counsellor" value={own.counsellorId} options={employeeOptions(options?.employees, "No counsellor recorded")} onChange={(counsellorId) => setFilters({ counsellorId })} />
            </>
          }
        />
      </div>
    </>
  );
}

export default function SalesPage() {
  return (
    <OwnerPage title="Sales & Revenue" description="Money earned, by day, agent, branch and procedure.">
      {(args) => <Sales {...args} />}
    </OwnerPage>
  );
}
