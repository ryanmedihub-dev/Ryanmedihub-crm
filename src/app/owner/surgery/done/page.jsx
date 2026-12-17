"use client";

import BreakdownBars from "@/components/owner/BreakdownBars";
import OwnerPage from "@/components/owner/OwnerPage";
import OwnerTable from "@/components/owner/OwnerTable";
import { FilterSelect } from "@/components/owner/TableFilters";
import useOwnerData from "@/components/owner/useOwnerData";
import { PHONE } from "@/components/owner/clinic/clinicUi";
import { Balance, PATIENT, TEAM_COLUMNS } from "@/components/owner/surgery/surgeryUi";
import { ErrorState, Panel, Skeleton } from "@/components/ui";
import { formatCount } from "@/lib/owner/format";

const KEYS = ["technique", "location", "doctorId", "missing"];
const none = <span className="text-amber-800">Not recorded</span>;
const COLUMNS = [
  { key: "date", label: "Date", format: "date", sort: true }, PATIENT, { key: "branch", label: "Branch" }, { key: "location", label: "Location", render: (r) => r.location || "—" }, { key: "ot", label: "OT", hidden: true, render: (r) => r.ot ?? "—" },
  { key: "technique", label: "Technique", render: (r) => r.technique || none }, { key: "graftsNeeded", label: "Grafts needed", format: "count", hidden: true }, { key: "grafts", label: "Grafts implanted", format: "count", sort: true, render: (r) => (r.graftsImplanted ? formatCount(r.graftsImplanted) : none) },
  ...TEAM_COLUMNS, { key: "pending", label: "Payment", sort: true, render: (r) => <Balance r={r} /> }, { ...PHONE, hidden: true },
];
const bars = (rows) => rows.map((r) => ({ key: r.key, label: r.label, value: r.surgeries, note: r.avgGrafts ? `${formatCount(r.avgGrafts)} grafts on average` : undefined, muted: r.key === "none" }));
const options = (rows = []) => rows.map((r) => ({ value: r.key, label: r.label }));

function Done({ filters, setFilters, params }) {
  const extra = Object.fromEntries(KEYS.map((k) => [k, params.get(k) || ""]));
  const { data: s, error, isLoading, refresh } = useOwnerData("/api/owner/surgery-dept/done-stats", filters);
  return (
    <>
      {error ? <ErrorState description={error.message} onRetry={refresh} /> : isLoading ? <Skeleton className="mb-5 h-72" /> : (
        <>
          {s.missing > 0 && <p className="mb-3 text-[13px] text-gray-600"><button type="button" onClick={() => setFilters({ missing: "details" })} className="font-medium text-indigo-700 hover:underline">{formatCount(s.missing)} of {formatCount(s.total)} surgeries have no grafts or no technique recorded</button></p>}
          <div className="mb-5 grid gap-4 md:grid-cols-2 2xl:grid-cols-4">
            <Panel title="By doctor" description="With two doctors, it counts for both"><BreakdownBars format="count" total={s.total} rows={bars(s.byDoctor)} onSelect={(doctorId) => setFilters({ doctorId })} /></Panel>
            <Panel title="By technique" description="As typed in the CRM"><BreakdownBars format="count" rows={bars(s.byTechnique)} onSelect={(technique) => setFilters({ technique })} /></Panel>
            <Panel title="By location" description="As typed in the CRM"><BreakdownBars format="count" rows={bars(s.byLocation)} onSelect={(location) => setFilters({ location })} /></Panel>
            <Panel title="By grafts implanted"><BreakdownBars format="count" rows={s.total ? s.grafts.map((g) => ({ key: g.key, label: g.label, value: g.count, muted: g.key === "none" })) : []} /></Panel>
          </div>
        </>
      )}
      <OwnerTable id="surgery-done" views title="Surgeries done" description="Surgery date in the period, up to today" path="/api/owner/surgery-dept/done" filters={filters} extra={extra} columns={COLUMNS} defaultSort={{ key: "date", dir: "desc" }} download={{ dataset: "surgery.list" }}
        emptyTitle="No surgeries match these filters" summary={(d) => `${formatCount(d.total)} surgeries`}
        controls={
          <>
            <FilterSelect label="Doctor" value={extra.doctorId} options={options(s?.byDoctor)} onChange={(doctorId) => setFilters({ doctorId })} />
            <FilterSelect label="Technique" value={extra.technique} options={options(s?.byTechnique)} onChange={(technique) => setFilters({ technique })} />
            <FilterSelect label="Location" value={extra.location} options={options(s?.byLocation)} onChange={(location) => setFilters({ location })} />
            <label className="inline-flex items-center gap-2 text-[13px] text-gray-600"><input type="checkbox" checked={!!extra.missing} onChange={(e) => setFilters({ missing: e.target.checked ? "details" : "" })} className="h-4 w-4 rounded border-gray-300 accent-indigo-600" />Details missing</label>
          </>
        } />
    </>
  );
}

export default function DonePage() {
  return <OwnerPage title="Surgeries done" description="Technique, grafts and team of every surgery done." filterBar={{ compare: false }}>{(args) => <Done {...args} />}</OwnerPage>;
}
