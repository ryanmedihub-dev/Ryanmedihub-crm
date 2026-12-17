"use client";

import Link from "next/link";
import { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Segmented } from "@/components/reports/FilterBar";
import KpiCard, { KpiGrid } from "@/components/owner/KpiCard";
import OwnerPage from "@/components/owner/OwnerPage";
import OwnerTable from "@/components/owner/OwnerTable";
import StatusBadge from "@/components/owner/StatusBadge";
import { FilterSearch, FilterSelect, employeeOptions } from "@/components/owner/TableFilters";
import Updated from "@/components/owner/Updated";
import useOwnerData from "@/components/owner/useOwnerData";
import { Contact, NAME, PHONE, STATUS, patientHref } from "@/components/owner/clinic/clinicUi";
import { Badge, EmptyState, ErrorState, Modal, Skeleton, buttonClass, inputClass } from "@/components/ui";
import { todayISTKey } from "@/lib/dates";
import { STATUS_LABELS } from "@/lib/owner/definitions";
import { formatCount, formatDate, formatMoney } from "@/lib/owner/format";
import { addDays, isDayKey } from "@/lib/owner/periods";

const LIST_STATUSES = ["NEW", "NOT_VISITED", "NOT_CONVERTED", "BOOKING_DONE", "SURGERY_BOOKED", "CLOSED"].map((value) => ({ value, label: STATUS_LABELS[value] }));
// An alert about missed appointments links with a status: that is a list.
const viewOf = (params) => params.get("view") || (params.get("status") ? "list" : "board");
const dayOf = (params) => (isDayKey(params.get("date")) ? params.get("date") : todayISTKey());

// Not seen yet today is "waiting"; the stored status says "didn't come" until they are.
const Pill = ({ r, future }) => (r.state === "waiting" ? <Badge tone="blue">{future ? "Upcoming" : "Waiting"}</Badge> : <StatusBadge status={r.status} />);

function Board({ filters, params }) {
  const date = dayOf(params);
  const { data: d, meta, error, isLoading, refreshing, refresh } = useOwnerData("/api/owner/clinic/day-board", { branch: filters.branch }, { date });
  const [open, setOpen] = useState(null);
  if (error) return <ErrorState description={error.message} onRetry={refresh} />;
  const t = d?.totals, future = date > todayISTKey(), past = date < todayISTKey();
  return (
    <>
      <div className="mb-3 flex items-center justify-between gap-3 text-xs text-gray-500"><span>{formatDate(date)}. The CRM records the day of a visit, not the time.</span><Updated meta={meta} onRefresh={refresh} busy={refreshing} /></div>
      <KpiGrid className="mb-5">
        <KpiCard label="Booked" info="Patients with this visit date." value={t?.booked} loading={isLoading} />
        <KpiCard definitionId="consulted" label="Came" value={t?.came} loading={isLoading} />
        {past
          ? <KpiCard label="Didn't come" info="The day is over and they were never seen." value={t?.missed} loading={isLoading} />
          : <KpiCard label={future ? "Upcoming" : "Waiting"} info="Not seen yet. After the day ends they count as didn't come." value={t?.waiting} loading={isLoading} />}
        <KpiCard definitionId="converted" value={t?.converted} loading={isLoading} />
      </KpiGrid>
      {isLoading ? <Skeleton className="h-96" /> : !t.booked ? <EmptyState title={`No appointments on ${formatDate(date)}`} description={future ? "Nobody has been booked for this day yet." : undefined} /> : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
          {d.columns.filter((c) => c.booked).map((c) => (
            <section key={c.key} aria-label={c.label} className="min-w-0 rounded-xl border border-gray-200 bg-gray-50/60">
              <header className="border-b border-gray-200 px-4 py-2.5">
                <h2 className="text-sm font-semibold text-gray-900">{c.label}</h2>
                <p className="text-xs tabular-nums text-gray-500">{[`${c.booked} booked`, `${c.came} came`, c.waiting && `${c.waiting} ${future ? "upcoming" : "waiting"}`, c.missed && `${c.missed} didn't come`].filter(Boolean).join(" · ")}</p>
              </header>
              <ul className="max-h-[32rem] space-y-2 overflow-y-auto p-2">
                {c.patients.map((r) => (
                  <li key={r.id}>
                    <button type="button" onClick={() => setOpen(r)} className="block w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-left hover:border-gray-300">
                      <span className="flex items-start justify-between gap-2"><span className="min-w-0 truncate text-sm font-medium text-gray-900">{r.name || "Unnamed patient"}</span><Pill r={r} future={future} /></span>
                      <span className="mt-0.5 block truncate text-xs text-gray-500">{[c.label !== r.branch && (r.branch || "No branch"), r.agent || "No agent recorded"].filter(Boolean).join(" · ")}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
      {open && (
        <Modal size="sm" title={open.name || "Unnamed patient"} description={[open.branch, formatDate(date)].filter(Boolean).join(" · ")} onClose={() => setOpen(null)} footer={<Link href={patientHref(open.id)} className={buttonClass("primary")}>Open the full file</Link>}>
          <div className="mb-4 flex flex-wrap items-center gap-3"><Pill r={open} future={future} /><Contact phone={open.phone} /></div>
          <dl className="grid grid-cols-2 gap-x-6 gap-y-3 text-sm">
            {[["Agent", open.agent || "—"], ["Counsellor", open.counsellor || "—"], ["Package", formatMoney(open.package)], ["Received", formatMoney(open.received)], ["Pending", formatMoney(open.pending)]].map(([l, v]) => <div key={l}><dt className="text-xs text-gray-500">{l}</dt><dd className="mt-0.5 text-gray-900">{v}</dd></div>)}
          </dl>
        </Modal>
      )}
    </>
  );
}

const COLUMNS = [
  NAME, PHONE, { key: "branch", label: "Branch" }, { key: "visitDate", label: "Visit date", format: "date", sort: true }, STATUS, { key: "agent", label: "Agent" }, { key: "counsellor", label: "Counsellor" },
  { key: "package", label: "Package", format: "money", sort: true }, { key: "pending", label: "Pending", format: "money", sort: true, hidden: true },
];
const KEYS = ["status", "agentId", "counsellorId", "q"];
function List({ filters, setFilters, params }) {
  const extra = Object.fromEntries(KEYS.map((k) => [k, params.get(k) || ""]));
  const { data: options } = useOwnerData("/api/owner/options");
  return (
    <OwnerTable id="clinic-appointments" views title="Appointments" description={extra.q ? "Search covers all dates" : "Visit date in the period"} path="/api/owner/patients/list" filters={filters} extra={extra} columns={COLUMNS}
      defaultSort={{ key: "visitDate", dir: "desc" }} download={{ dataset: "patients" }} emptyTitle="No appointments match these filters" summary={(d) => `${formatCount(d.total)} appointments`}
      controls={
        <>
          <FilterSearch value={extra.q} onChange={(q) => setFilters({ q })} />
          <FilterSelect label="Status" value={extra.status} options={LIST_STATUSES} onChange={(status) => setFilters({ status, view: "list" })} />
          <FilterSelect label="Agent" value={extra.agentId} options={employeeOptions(options?.employees, "No agent recorded")} onChange={(agentId) => setFilters({ agentId })} />
          <FilterSelect label="Counsellor" value={extra.counsellorId} options={employeeOptions(options?.employees, "No counsellor recorded")} onChange={(counsellorId) => setFilters({ counsellorId })} />
        </>
      } />
  );
}

function Stepper({ params, setFilters }) {
  const date = dayOf(params), today = todayISTKey(), go = (day) => setFilters({ date: day === today ? "" : day });
  return (
    <span className="flex items-center gap-1.5">
      <button type="button" aria-label="Day before" onClick={() => go(addDays(date, -1))} className={buttonClass("secondary", "icon-sm")}><ChevronLeft className="h-4 w-4" aria-hidden /></button>
      <input type="date" aria-label="Day" value={date} onChange={(e) => e.target.value && go(e.target.value)} className={inputClass(false, "w-36")} />
      <button type="button" aria-label="Day after" onClick={() => go(addDays(date, 1))} className={buttonClass("secondary", "icon-sm")}><ChevronRight className="h-4 w-4" aria-hidden /></button>
      {date !== today && <button type="button" onClick={() => go(today)} className={buttonClass("ghost", "sm")}>Today</button>}
    </span>
  );
}

export default function AppointmentsPage() {
  return (
    <OwnerPage title="Appointments" description="Who is booked, who came and who didn't." defaultPreset="today"
      filterBar={({ params }) => ({ period: viewOf(params) === "list", compare: false })}
      pageFilters={(args) => (
        <>
          {viewOf(args.params) === "board" && <Stepper {...args} />}
          <Segmented label="View" options={[{ value: "board", label: "Day board" }, { value: "list", label: "List" }]} value={viewOf(args.params)} onChange={(view) => args.setFilters({ view, ...(view === "board" && { status: "" }) })} />
        </>
      )}>
      {(args) => (viewOf(args.params) === "list" ? <List {...args} /> : <Board {...args} />)}
    </OwnerPage>
  );
}
