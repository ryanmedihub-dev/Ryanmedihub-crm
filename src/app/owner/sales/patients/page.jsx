"use client";

import { Segmented } from "@/components/reports/FilterBar";
import OwnerPage from "@/components/owner/OwnerPage";
import OwnerTable from "@/components/owner/OwnerTable";
import { FilterSearch, FilterSelect } from "@/components/owner/TableFilters";
import { PATIENTS } from "@/components/owner/sales/salesUi";
import useOwnerData from "@/components/owner/useOwnerData";
import { STATUS_LABELS } from "@/lib/owner/definitions";
import { formatCount } from "@/lib/owner/format";

const STATUSES = Object.entries(STATUS_LABELS).map(([value, label]) => ({ value, label }));

function Patients({ filters, setFilters, params }) {
  const get = (k) => params.get(k) || "";
  const dateField = get("dateField") === "createdAt" ? "createdAt" : "visitDate";
  const { data: org } = useOwnerData("/api/owner/sales-dept/agents", filters, { pageSize: 1, withOptions: 1 });
  const who = [{ value: "direct", label: "Direct clinic" }, { value: "none", label: "Nobody recorded" }, ...(org?.options.agents || [])];
  return (
    <OwnerTable id="sales-patients" views title="Patients brought" description="Patients with someone recorded as bringing them" path="/api/owner/patients/list" filters={filters}
      extra={{ dateField, agentId: get("agentId") || "any", tl: get("tl"), status: get("status"), q: get("q") }} defaultSort={{ key: "visitDate", dir: "desc" }} columns={PATIENTS} download={{ dataset: "salesDept.patients" }} pageSize={50}
      toolbar={<Segmented label="Date used" options={[{ value: "visitDate", label: "Visit date" }, { value: "createdAt", label: "Day added" }]} value={dateField} onChange={(v) => setFilters({ dateField: v === "visitDate" ? "" : v })} />}
      summary={(d) => `${formatCount(d.total)} patients${d.allDates ? " · a search looks at all dates" : ""}`}
      controls={
        <>
          <FilterSearch value={get("q")} onChange={(q) => setFilters({ q })} />
          <FilterSelect label="Brought by" allLabel="Brought by: anyone" value={get("agentId")} options={who} onChange={(agentId) => setFilters({ agentId })} className="md:w-52" />
          <FilterSelect label="Team leader" value={get("tl")} options={org?.options.tls} onChange={(tl) => setFilters({ tl })} />
          <FilterSelect label="Status" value={get("status")} options={STATUSES} onChange={(status) => setFilters({ status })} />
        </>
      } />
  );
}

export default function SalesPatientsPage() {
  return <OwnerPage title="Patients brought" description="Patients brought in by sales." filterBar={{ compare: false }}>{(args) => <Patients {...args} />}</OwnerPage>;
}
