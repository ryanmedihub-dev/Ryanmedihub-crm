"use client";

import Link from "next/link";
import KpiCard, { KpiGrid } from "@/components/owner/KpiCard";
import OwnerPage from "@/components/owner/OwnerPage";
import OwnerTable from "@/components/owner/OwnerTable";
import OwnerTabs from "@/components/owner/OwnerTabs";
import { FilterSearch, FilterSelect } from "@/components/owner/TableFilters";
import TrendChart from "@/components/owner/TrendChart";
import Updated from "@/components/owner/Updated";
import useOwnerData from "@/components/owner/useOwnerData";
import { PHONE, patientHref } from "@/components/owner/clinic/clinicUi";
import { linkClass } from "@/components/owner/sales/salesUi";
import { PATIENT } from "@/components/owner/surgery/surgeryUi";
import { Badge, ErrorState, Panel, Skeleton } from "@/components/ui";
import { formatCount } from "@/lib/owner/format";

const TYPES = [["PRP", "PRP", "#2563eb"], ["GFC", "GFC", "#f59e0b"], ["Canacot", "Canacot", "#14b8a6"], ["Biotin", "Biotin", "#a855f7"], ["Mesotherapy", "Mesotherapy", "#64748b"]];
const SESSIONS = [
  { key: "date", label: "Date", format: "date" }, { key: "name", label: "Patient", render: (r) => (r.patientId ? <Link href={patientHref(r.patientId)} className={linkClass}>{r.name || "—"}</Link> : r.name || "—") }, { key: "branch", label: "Branch" }, { key: "typeLabel", label: "Type" },
  { key: "status", label: "Payment", render: (r) => <Badge tone={r.status === "paid" ? "green" : "amber"}>{r.status === "paid" ? "Paid" : "No payment found"}</Badge> }, { key: "amount", label: "Amount", format: "money" }, { key: "method", label: "Method", render: (r) => r.method || "—" }, { key: "number", label: "Session no.", render: (r) => r.number ?? "—" }, { ...PHONE, hidden: true },
];
const CARE = [
  PATIENT, { key: "date", label: "Surgery date", format: "date" }, { key: "daysSince", label: "Days since", format: "count", sort: true }, { key: "branch", label: "Branch", sort: true }, { key: "doctor", label: "Doctor", render: (r) => r.doctor || "—" }, PHONE,
  { key: "lastSession", label: "Last session", format: "date", sort: true }, { key: "headwash", label: "Head wash", format: "date" }, { key: "bandage", label: "Bandage removal", format: "date" },
];
const VIEWS = [
  { value: "noSession", label: "No session since surgery", title: "Surgery 30–120 days ago, no PRP or GFC session recorded since", empty: "Everyone has a session recorded" }, { value: "sessions", label: "Last session", title: "Surgery 30–120 days ago, with the last session", empty: "No surgeries in that time" },
  { value: "wash", label: "Head wash or bandage missing", title: "Surgery 1–14 days ago, head wash or bandage removal not recorded", empty: "Everything is recorded" }, { value: "washAll", label: "All recent surgeries", title: "Surgery 1–14 days ago", empty: "No surgeries in the last 14 days" },
];

function Aftercare({ filters, setFilters, params }) {
  const type = params.get("type") || "", status = params.get("status") || "", q = params.get("q") || "";
  const view = VIEWS.find((v) => v.value === params.get("view")) || VIEWS[0];
  const { data: s, meta, error, isLoading, refreshing, refresh } = useOwnerData("/api/owner/surgery-dept/sessions", filters, { pageSize: 1 });
  const F = { branch: filters.branch }, care = useOwnerData("/api/owner/surgery-dept/aftercare", F, { pageSize: 1 });
  const t = s?.summary, c = care.data;
  return (
    <>
      <div className="mb-3 flex justify-end"><Updated meta={meta} onRefresh={refresh} busy={refreshing} /></div>
      {error ? <ErrorState description={error.message} onRetry={refresh} /> : (
        <>
          <KpiGrid className="mb-5">
            <KpiCard label="Sessions" info="PRP, GFC, Canacot, Biotin and mesotherapy in the period: paid entries, and sessions on a patient with no payment found in the period." value={t?.total} loading={isLoading} />
            <KpiCard label="Paid" value={t?.paid} loading={isLoading} />
            <KpiCard label="No payment found" info="A session is on the patient and no payment of that type in the period. It may be part of their package." value={t?.unpaid} loading={isLoading} />
            <KpiCard label="Money from sessions" format="money" value={t?.revenue} loading={isLoading} />
          </KpiGrid>
          {isLoading ? <Skeleton className="mb-5 h-72" /> : (
            <Panel title="Sessions per day" description="By type" className="mb-5">
              <TrendChart label="Sessions per day by type" format="count" data={s.byDay.map(({ key, label: _l, ...counts }) => ({ bucket: key, ...counts }))} series={TYPES.filter(([k]) => t.byType[k].paid + t.byType[k].unpaid > 0).map(([key, label, color]) => ({ key, label, color, stack: "s" }))} />
            </Panel>
          )}
        </>
      )}
      <OwnerTable id="surgery-sessions" title="Sessions" description="In the period, newest first" path="/api/owner/surgery-dept/sessions" filters={filters} extra={{ type, status }} columns={SESSIONS} download={{ dataset: "surgery.sessions" }} emptyTitle="No sessions match these filters" summary={(d) => `${formatCount(d.total)} sessions`}
        controls={
          <>
            <FilterSelect label="Type" value={type} options={TYPES.map(([value, label]) => ({ value, label }))} onChange={(v) => setFilters({ type: v })} />
            <FilterSelect label="Payment" value={status} options={[{ value: "paid", label: "Paid" }, { value: "unpaid", label: "No payment found" }]} onChange={(v) => setFilters({ status: v })} />
          </>
        } />

      <h2 className="mb-1 mt-8 text-base font-semibold text-gray-900">After surgery</h2>
      <p className="mb-3 text-[13px] text-gray-600">As of now, whatever the period. The CRM records sessions after they happen and has no planned dates, so this shows what is recorded and what isn&apos;t, not who is overdue.</p>
      {c && <p className="mb-3 text-[13px] tabular-nums text-gray-600">{formatCount(c.sessions.none)} of {formatCount(c.sessions.surgeries)} patients operated 30–120 days ago have no session since. In the last 14 days, head wash is recorded for {formatCount(c.wash.headwash)} and bandage removal for {formatCount(c.wash.bandage)} of {formatCount(c.wash.surgeries)} surgeries.</p>}
      <OwnerTabs label="Show" tabs={VIEWS} value={view.value} onChange={(v) => setFilters({ view: v === "noSession" ? "" : v })} className="mb-3" />
      <OwnerTable key={view.value} id="surgery-aftercare" title={view.title} path="/api/owner/surgery-dept/aftercare" filters={F} extra={{ view: view.value, q }} columns={CARE} defaultSort={{ key: "daysSince", dir: "desc" }} download={{ dataset: "surgery.aftercare" }} emptyTitle={view.empty}
        summary={(d) => `${formatCount(d.total)} patients`} controls={<FilterSearch value={q} onChange={(v) => setFilters({ q: v })} />} />
    </>
  );
}

export default function AftercarePage() {
  return <OwnerPage title="Aftercare" description="PRP and GFC sessions, head wash and bandage removal." filterBar={{ compare: false }}>{(args) => <Aftercare {...args} />}</OwnerPage>;
}
