"use client";

import Link from "next/link";
import { useState } from "react";
import BreakdownBars from "@/components/owner/BreakdownBars";
import DownloadButton from "@/components/owner/DownloadButton";
import KpiCard, { KpiGrid } from "@/components/owner/KpiCard";
import OwnerPage from "@/components/owner/OwnerPage";
import OwnerTable from "@/components/owner/OwnerTable";
import OwnerTabs from "@/components/owner/OwnerTabs";
import StatusBadge from "@/components/owner/StatusBadge";
import { FilterChip, FilterSelect } from "@/components/owner/TableFilters";
import TrendChart from "@/components/owner/TrendChart";
import Updated from "@/components/owner/Updated";
import useOwnerData from "@/components/owner/useOwnerData";
import { ErrorState, Panel, Skeleton } from "@/components/ui";
import { PRP_LABELS } from "@/lib/owner/definitions";
import { formatCount } from "@/lib/owner/format";
import { autoGroup, bucketPeriod } from "@/lib/owner/periods";

const TABS = [{ value: "branch", label: "By branch" }, { value: "technique", label: "By technique" }, { value: "location", label: "By OT / location" }, { value: "doctor", label: "By doctor" }];
const PRP_COLORS = { PRP: "var(--color-indigo-500)", GFC: "var(--color-teal-500)", Canacot: "var(--color-amber-500)", Biotin: "var(--color-rose-400)", Mesotherapy: "var(--color-gray-400)" };
const KEYS = ["technique", "doctorId"];
const patient = (r) => <Link href={`/owner/patients/${r.id || r.patientId}`} className="font-medium text-gray-900 hover:underline">{r.name || "—"}</Link>;

const SURGERY_COLUMNS = [
  { key: "date", label: "Date", format: "date", sort: true },
  { key: "name", label: "Patient", sort: true, render: patient },
  { key: "branch", label: "Branch" },
  { key: "technique", label: "Technique" },
  { key: "graftsImplanted", label: "Grafts", format: "count", sort: true },
  { key: "doctor", label: "Doctor" },
  { key: "location", label: "Location" },
  { key: "ot", label: "OT", format: "count", hidden: true },
  { key: "graftsNeeded", label: "Grafts needed", format: "count", hidden: true },
  { key: "donorCondition", label: "Donor", hidden: true },
  { key: "seniorTech", label: "Senior tech", hidden: true },
  { key: "implanterRight", label: "Implanter R", hidden: true },
  { key: "implanterLeft", label: "Implanter L", hidden: true },
  { key: "graftingPerson", label: "Grafting", hidden: true },
  { key: "helper", label: "Helpers", hidden: true },
  { key: "package", label: "Package", format: "money", hidden: true },
  { key: "pending", label: "Pending", format: "money", sort: true },
];
const WAITING_COLUMNS = [
  { key: "name", label: "Patient", render: patient },
  { key: "phone", label: "Phone" },
  { key: "branch", label: "Branch" },
  { key: "status", label: "Status", render: (r) => <StatusBadge status={r.status} /> },
  { key: "package", label: "Package", format: "money" },
  { key: "received", label: "Paid", format: "money" },
  { key: "pending", label: "Pending", format: "money" },
  { key: "counsellor", label: "Counsellor" },
  { key: "daysSincePayment", label: "Days since payment", format: "count" },
];

function Trend({ filters, setFilters }) {
  const group = autoGroup(filters);
  const { data, error, isLoading, refresh } = useOwnerData("/api/owner/surgery/by-group", filters, { groupBy: group });
  return (
    <Panel title={`Surgeries per ${group}`} description="Bars: surgeries. Line: grafts implanted (right axis), where recorded">
      {error ? <ErrorState description={error.message} onRetry={refresh} /> : isLoading ? <Skeleton className="h-64" />
        : <TrendChart data={data.rows.map((r) => ({ bucket: r.key, surgeries: r.surgeries, grafts: r.grafts }))} group={group} format="count"
            series={[{ key: "surgeries", label: "Surgeries" }, { key: "grafts", label: "Grafts implanted", type: "line", right: true }]}
            onSelect={(b) => { const p = bucketPeriod(b, group, filters); setFilters({ preset: "custom", ...p }); }} label="Surgeries over time" />}
    </Panel>
  );
}

function Breakdown({ filters, onPick }) {
  const [tab, setTab] = useState("branch");
  const { data, error, isLoading, refresh } = useOwnerData("/api/owner/surgery/by-group", filters, { groupBy: tab });
  return (
    <Panel title="Where and by whom" description={tab === "doctor" ? "A surgery with two doctors counts for each" : undefined}>
      <OwnerTabs label="Split by" tabs={TABS} value={tab} onChange={setTab} className="mb-4" />
      {error ? <ErrorState description={error.message} onRetry={refresh} /> : isLoading ? <Skeleton className="h-56" />
        : <BreakdownBars format="count" rows={data.rows.map((r) => ({ key: r.key, label: r.label, value: r.surgeries, note: r.grafts ? `${formatCount(r.grafts)} grafts` : undefined, muted: r.key === "none" }))}
            onSelect={tab === "technique" || tab === "doctor" ? (key) => key !== "none" && onPick(tab === "doctor" ? "doctorId" : "technique", key) : undefined} />}
    </Panel>
  );
}

function Prp({ filters }) {
  const [type, setType] = useState("all");
  const { data, error, isLoading, refresh } = useOwnerData("/api/owner/surgery/prp", filters, { type, pageSize: 1 });
  const types = Object.keys(PRP_LABELS);
  return (
    <Panel title="PRP / GFC sessions" description="Paid = a payment was made; unpaid = scheduled on the patient with no payment yet"
      actions={
        <>
          <FilterSelect label="Type" value={type === "all" ? "" : type} options={types.map((t) => ({ value: t, label: PRP_LABELS[t] }))} onChange={(v) => setType(v || "all")} />
          <DownloadButton dataset="patients.prpSessions" filters={filters} extra={{ type }} />
        </>
      }>
      {error ? <ErrorState description={error.message} onRetry={refresh} /> : isLoading ? <Skeleton className="h-64" /> : (
        <>
          <p className="mb-3 text-sm text-gray-700">
            <span className="font-semibold text-gray-900">{formatCount(data.total)}</span> sessions · {formatCount((type === "all" ? data.summary : data.summary.byType[type]).paid)} paid · {formatCount((type === "all" ? data.summary : data.summary.byType[type]).unpaid)} unpaid
            {type !== "all" && <span className="text-gray-500"> (all types: {formatCount(data.summary.total)})</span>}
          </p>
          <TrendChart data={data.byDay.map((d) => ({ ...d, bucket: d.key }))} group="day" format="count" height={220} label="Sessions per day"
            series={types.filter((t) => type === "all" || t === type).map((t) => ({ key: t, label: PRP_LABELS[t], stack: "s", color: PRP_COLORS[t] }))} />
        </>
      )}
    </Panel>
  );
}

function Surgery({ filters, setFilters, params }) {
  const own = Object.fromEntries(KEYS.map((k) => [k, params.get(k) || ""]));
  const { data: k, meta, error, isLoading, refreshing, refresh } = useOwnerData("/api/owner/surgery/kpis", filters);
  const prev = filters.compare !== false ? k?.previous : undefined;
  const doctors = useOwnerData("/api/owner/surgery/by-group", filters, { groupBy: "doctor" });
  const doctorName = doctors.data?.rows.find((r) => r.key === own.doctorId)?.label;
  const pick = (key, value) => { setFilters({ [key]: value }); document.getElementById("surgeries")?.scrollIntoView({ behavior: "smooth" }); };

  return (
    <>
      <div className="mb-3 flex justify-end"><Updated meta={meta} onRefresh={refresh} busy={refreshing} /></div>
      {error && <ErrorState className="mb-4" description={error.message} onRetry={refresh} />}
      <KpiGrid className="mb-4 xl:grid-cols-5">
        <KpiCard label="Surgeries done" info="Surgery date in the period, up to now." value={k?.surgeries} previous={prev?.surgeries} loading={isLoading} href="#surgeries"
          note={k?.noTeam ? `${formatCount(k.noTeam)} with no doctor recorded` : undefined} />
        <KpiCard label="Grafts implanted" info="Sum of grafts implanted, where recorded." value={k?.grafts} previous={prev?.grafts} loading={isLoading}
          note={k ? `recorded for ${formatCount(k.withGrafts)} of ${formatCount(k.surgeries)}` : undefined} />
        <KpiCard label="Avg grafts / surgery" info="Grafts implanted ÷ surgeries that have grafts recorded." value={k?.avgGrafts} previous={prev?.avgGrafts} loading={isLoading} />
        <KpiCard label="Waiting for surgery date" info="Paid patients (full or booking) with no surgery date yet. As of now, not the period." value={k?.waiting} loading={isLoading} href="#waiting" />
        <KpiCard label="PRP / GFC sessions" info="Sessions dated in the period, paid or scheduled." value={k?.prpSessions} previous={prev?.prpSessions} loading={isLoading} href="#prp"
          note={k ? `${formatCount(k.prpPaid)} paid` : undefined} />
      </KpiGrid>

      <div className="mb-4 grid gap-4 lg:grid-cols-5">
        <div className="lg:col-span-3"><Trend filters={filters} setFilters={setFilters} /></div>
        <div className="lg:col-span-2"><Breakdown filters={filters} onPick={pick} /></div>
      </div>

      <div id="surgeries" className="mb-4 scroll-mt-20">
        <OwnerTable id="surgeries" title="Surgeries" path="/api/owner/surgery/list" filters={filters} extra={own} defaultSort={{ key: "date", dir: "desc" }}
          columns={SURGERY_COLUMNS} download={{ dataset: "surgery.list" }} summary={(d) => `${formatCount(d.total)} surgeries`}
          controls={(own.technique || own.doctorId) && (
            <>
              {own.technique && <FilterChip onClear={() => setFilters({ technique: "" })}>Technique: {own.technique}</FilterChip>}
              {own.doctorId && <FilterChip onClear={() => setFilters({ doctorId: "" })}>Doctor: {doctorName || "selected"}</FilterChip>}
            </>
          )} />
      </div>

      <div id="waiting" className="mb-4 scroll-mt-20">
        <OwnerTable id="surgery-waiting" title="Waiting for a surgery date" description="Paid patients (full or booking) with no surgery date yet. Longest since last payment first"
          path="/api/owner/surgery/upcoming" filters={filters} columns={WAITING_COLUMNS} download={{ dataset: "surgery.upcoming" }} summary={(d) => `${formatCount(d.total)} patients`} />
      </div>

      <div id="prp" className="scroll-mt-20"><Prp filters={filters} /></div>
    </>
  );
}

export default function SurgeryPage() {
  return (
    <OwnerPage title="Surgery & OT" description="Surgeries, OT team, grafts and PRP/GFC sessions.">
      {(args) => <Surgery {...args} />}
    </OwnerPage>
  );
}
