"use client";

import BreakdownBars from "@/components/owner/BreakdownBars";
import OwnerPage from "@/components/owner/OwnerPage";
import OwnerTable from "@/components/owner/OwnerTable";
import { FilterSearch, FilterSelect, employeeOptions } from "@/components/owner/TableFilters";
import useOwnerData from "@/components/owner/useOwnerData";
import { CONSULTATIONS } from "@/components/owner/clinic/clinicUi";
import { ErrorState, Panel, Skeleton } from "@/components/ui";
import { STATUS_LABELS } from "@/lib/owner/definitions";
import { formatCount, formatPercent } from "@/lib/owner/format";

const KEYS = ["counsellorId", "agentId", "technique", "status", "q"];
const STATUSES = ["NOT_CONVERTED", "BOOKING_DONE", "SURGERY_BOOKED", "CLOSED"].map((value) => ({ value, label: STATUS_LABELS[value] }));
// Bars are patients who came; those with nothing recorded stay below, in grey.
const bars = (rows) => rows.map((r) => ({ key: r.key, label: r.label, value: r.consulted, note: r.consulted ? `${formatCount(r.converted)} converted (${formatPercent((r.converted / r.consulted) * 100)})` : undefined, muted: r.key === "none" || !!r.placeholder }));

function Consultations({ filters, setFilters, params }) {
  const extra = Object.fromEntries(KEYS.map((k) => [k, params.get(k) || ""]));
  const { data: s, error, isLoading, refresh } = useOwnerData("/api/owner/clinic/consultation-stats", filters);
  const { data: options } = useOwnerData("/api/owner/options");
  return (
    <>
      {error ? <ErrorState description={error.message} onRetry={refresh} /> : isLoading ? <Skeleton className="mb-5 h-72" /> : (
        <>
          <p className="mb-3 text-[13px] tabular-nums text-gray-600">{formatCount(s.consulted)} patients came · {formatCount(s.converted)} converted · {formatPercent(s.conversionRate)}</p>
          <div className="mb-5 grid gap-4 xl:grid-cols-3">
            <Panel title="By counsellor" description="Click one to filter the list"><BreakdownBars format="count" rows={bars(s.byCounsellor)} onSelect={(counsellorId) => setFilters({ counsellorId })} /></Panel>
            <Panel title="By technique suggested" description="Click one to filter the list"><BreakdownBars format="count" rows={bars(s.byTechnique)} onSelect={(technique) => setFilters({ technique })} /></Panel>
            <Panel title="By final package" description="Patients who came"><BreakdownBars format="count" rows={s.consulted ? bars(s.packages) : []} /></Panel>
          </div>
        </>
      )}
      <OwnerTable id="clinic-consultations" views title="Consultations" description={extra.q ? "Search covers all dates" : "Patients who came, by visit date"} path="/api/owner/clinic/consultations" filters={filters} extra={extra} columns={CONSULTATIONS}
        defaultSort={{ key: "visitDate", dir: "desc" }} download={{ dataset: "clinic.consultations" }} emptyTitle="No consultations match these filters" summary={(d) => `${formatCount(d.total)} consultations`}
        controls={
          <>
            <FilterSearch value={extra.q} onChange={(q) => setFilters({ q })} />
            <FilterSelect label="Counsellor" value={extra.counsellorId} options={employeeOptions(options?.employees, "No counsellor recorded")} onChange={(counsellorId) => setFilters({ counsellorId })} />
            <FilterSelect label="Technique" value={extra.technique} options={(s?.byTechnique || []).map((r) => ({ value: r.key, label: r.label }))} onChange={(technique) => setFilters({ technique })} />
            <FilterSelect label="Status" value={extra.status} options={STATUSES} onChange={(status) => setFilters({ status })} />
            <FilterSelect label="Agent" value={extra.agentId} options={employeeOptions(options?.employees, "No agent recorded")} onChange={(agentId) => setFilters({ agentId })} />
          </>
        } />
    </>
  );
}

export default function ConsultationsPage() {
  return <OwnerPage title="Consultations" description="What was suggested, what they chose, and who converted." filterBar={{ compare: false }}>{(args) => <Consultations {...args} />}</OwnerPage>;
}
