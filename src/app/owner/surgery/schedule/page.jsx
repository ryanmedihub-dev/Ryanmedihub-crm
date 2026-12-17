"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { Segmented } from "@/components/reports/FilterBar";
import OwnerPage from "@/components/owner/OwnerPage";
import OwnerTable from "@/components/owner/OwnerTable";
import { FilterSearch, FilterSelect } from "@/components/owner/TableFilters";
import Updated from "@/components/owner/Updated";
import useOwnerData from "@/components/owner/useOwnerData";
import { PHONE } from "@/components/owner/clinic/clinicUi";
import OtCalendar, { rangeOf, stepDay } from "@/components/owner/surgery/OtCalendar";
import { Balance, PATIENT, StateBadge, TEAM_COLUMNS } from "@/components/owner/surgery/surgeryUi";
import { ErrorState, Panel, Skeleton, buttonClass } from "@/components/ui";
import { todayISTKey } from "@/lib/dates";
import { formatBucket, formatCount } from "@/lib/owner/format";
import { isDayKey } from "@/lib/owner/periods";

const VIEWS = [{ value: "day", label: "Day" }, { value: "week", label: "Week" }, { value: "month", label: "Month" }, { value: "list", label: "List" }];
// An alert links to one day.
const viewOf = (params) => (VIEWS.some((v) => v.value === params.get("view")) ? params.get("view") : params.get("day") ? "day" : "week");
const dayOf = (params) => (isDayKey(params.get("day")) ? params.get("day") : todayISTKey());
const KEYS = ["location", "ot", "doctorId", "state", "q"];
const STATES = [{ value: "scheduled", label: "Scheduled" }, { value: "today", label: "Today" }, { value: "done", label: "Done" }, { value: "noDoctor", label: "No doctor recorded" }];

function Filters({ extra, options, setFilters, list }) {
  return (
    <>
      <FilterSearch value={extra.q} onChange={(q) => setFilters({ q })} />
      <FilterSelect label="Location" value={extra.location} options={options?.locations} onChange={(location) => setFilters({ location })} />
      <FilterSelect label="OT" value={extra.ot} options={options?.ots} onChange={(ot) => setFilters({ ot })} />
      <FilterSelect label="Doctor" value={extra.doctorId} options={[{ value: "none", label: "No doctor recorded" }, ...(options?.doctors || [])]} onChange={(doctorId) => setFilters({ doctorId })} />
      {list && <FilterSelect label="Status" value={extra.state} options={STATES} onChange={(state) => setFilters({ state })} />}
    </>
  );
}

const COLUMNS = [
  { key: "date", label: "Date", format: "date", sort: true }, PATIENT, { key: "state", label: "Status", render: (r) => <StateBadge state={r.state} /> }, { key: "branch", label: "Branch" }, { key: "place", label: "Location", sort: true }, { key: "ot", label: "OT", sort: true, render: (r) => r.ot ?? "—" },
  { key: "technique", label: "Technique", render: (r) => r.technique || "—" }, { key: "graftsNeeded", label: "Grafts needed", format: "count", sort: true }, ...TEAM_COLUMNS, { key: "pending", label: "Payment", sort: true, render: (r) => <Balance r={r} /> }, { ...PHONE, hidden: true },
];

function List({ filters, setFilters, params }) {
  const extra = Object.fromEntries(KEYS.map((k) => [k, params.get(k) || ""]));
  const { data } = useOwnerData("/api/owner/surgery-dept/schedule", filters, { pageSize: 1 }); // the filters' choices
  return (
    <OwnerTable id="surgery-schedule" views title="Surgeries by date" description="Surgery date in the period" path="/api/owner/surgery-dept/schedule" filters={filters} extra={extra} columns={COLUMNS} defaultSort={{ key: "date", dir: "asc" }} download={{ dataset: "surgery.schedule" }} pageSize={50}
      emptyTitle="No surgeries match these filters" summary={(d) => `${formatCount(d.total)} surgeries · ${formatCount(d.counts.scheduled)} still to come · ${formatCount(d.counts.noDoctor)} with no doctor recorded`}
      controls={<Filters extra={extra} options={data?.options} setFilters={setFilters} list />} />
  );
}

function Calendar({ filters, setFilters, params }) {
  const view = viewOf(params), day = dayOf(params), today = todayISTKey(), { from, to } = rangeOf(view, day);
  const extra = Object.fromEntries(KEYS.filter((k) => k !== "state").map((k) => [k, params.get(k) || ""]));
  const { data: d, meta, error, isLoading, refreshing, refresh } = useOwnerData("/api/owner/surgery-dept/schedule", { preset: "custom", from, to, branch: filters.branch }, { ...extra, all: 1 });
  const title = view === "month" ? formatBucket(day.slice(0, 7), "month") : formatBucket(view === "day" ? day : from, view);
  return (
    <Panel flush title={title} description={d ? `${formatCount(d.total)} surgeries${d.counts.noDoctor ? `, ${formatCount(d.counts.noDoctor)} with no doctor recorded` : ""}${view === "month" ? ", in the weeks shown" : ""}` : " "} actions={<Updated meta={meta} onRefresh={refresh} busy={refreshing} />}>
      <div className="grid grid-cols-2 gap-2 border-b border-gray-100 px-4 py-3 md:flex md:flex-wrap md:items-center sm:px-5"><Filters extra={extra} options={d?.options} setFilters={setFilters} /></div>
      {error ? <ErrorState description={error.message} onRetry={refresh} /> : isLoading ? <Skeleton className="m-5 h-96" /> : <OtCalendar view={view} day={day} today={today} rows={d.rows} onDay={(to_) => setFilters({ view: "day", day: to_ })} />}
    </Panel>
  );
}

function Stepper({ params, setFilters }) {
  const view = viewOf(params), day = dayOf(params), today = todayISTKey(), go = (d) => setFilters({ view, day: d === today ? "" : d });
  return (
    <span className="flex items-center gap-1.5">
      <button type="button" aria-label={`Previous ${view}`} onClick={() => go(stepDay(view, day, -1))} className={buttonClass("secondary", "icon-sm")}><ChevronLeft className="h-4 w-4" aria-hidden /></button>
      <button type="button" onClick={() => go(today)} className={buttonClass("secondary", "sm")}>Today</button>
      <button type="button" aria-label={`Next ${view}`} onClick={() => go(stepDay(view, day, 1))} className={buttonClass("secondary", "icon-sm")}><ChevronRight className="h-4 w-4" aria-hidden /></button>
    </span>
  );
}

export default function SchedulePage() {
  return (
    <OwnerPage title="OT schedule" description="Surgeries by day, location and OT."
      filterBar={({ params }) => ({ period: viewOf(params) === "list", compare: false })}
      pageFilters={(args) => (
        <>
          <Segmented label="View" options={VIEWS} value={viewOf(args.params)} onChange={(view) => args.setFilters({ view })} />
          {viewOf(args.params) !== "list" && <Stepper {...args} />}
        </>
      )}>
      {(args) => (viewOf(args.params) === "list" ? <List {...args} /> : <Calendar {...args} />)}
    </OwnerPage>
  );
}
