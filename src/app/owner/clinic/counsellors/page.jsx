"use client";

import OwnerPage from "@/components/owner/OwnerPage";
import OwnerTable from "@/components/owner/OwnerTable";
import { FilterSearch, FilterSelect } from "@/components/owner/TableFilters";
import { CounsellorName, counsellorHref } from "@/components/owner/clinic/clinicUi";
import { BRANCH_NOTE, targetText } from "@/components/owner/sales/salesUi";
import { formatCount } from "@/lib/owner/format";

const figure = (key, label, format = "count") => ({ key, label, format, sort: true });
const COLUMNS = [
  { key: "name", label: "Counsellor", sort: true, render: (r) => <CounsellorName r={r} /> }, { key: "branch", label: "Branch", sort: true, render: (r) => (r.placeholder ? "—" : r.branch || "—") },
  figure("counselled", "Counselled"), figure("converted", "Converted"), figure("conversionRate", "Conversion", "percent"), figure("packageValue", "Package value sold", "money"), figure("avgPackage", "Average package", "money"),
  figure("revenue", "Paid by their patients", "money"), { key: "target", label: "Target", render: targetText }, figure("achievement", "Achieved", "percent"),
];

function Counsellors({ filters, setFilters, params }) {
  const extra = { status: params.get("status") || "", q: params.get("q") || "" };
  return (
    <OwnerTable id="clinic-counsellors" views title="Counsellors" description={`Active counsellors, and everyone who counselled in the period. ${BRANCH_NOTE}.`} path="/api/owner/clinic/counsellors" filters={filters} extra={extra} columns={COLUMNS} pageSize={50}
      defaultSort={{ key: "converted", dir: "desc" }} rowHref={(r) => (r.placeholder ? null : counsellorHref(r.id))} download={{ dataset: "clinic.counsellors" }} emptyTitle="No counsellors match these filters"
      summary={(d) => [`${formatCount(d.total)} counsellors`, d.none.counselled > 0 && `${formatCount(d.none.counselled)} more consultations have no counsellor recorded`, d.targetMonth && !d.hasTargets && "no counsellor targets set for this month"].filter(Boolean).join(" · ")}
      totals={(d) => ({ ...d.totals, revenue: Math.round(d.totals.revenue), packageValue: Math.round(d.totals.packageValue) })}
      controls={
        <>
          <FilterSearch value={extra.q} onChange={(q) => setFilters({ q })} placeholder="Name or ID" />
          <FilterSelect label="Status" value={extra.status} options={[{ value: "active", label: "Active" }, { value: "left", label: "Left" }]} onChange={(status) => setFilters({ status })} />
        </>
      } />
  );
}

export default function CounsellorsPage() {
  return <OwnerPage title="Counsellors" description="Every counsellor's numbers." filterBar={{ compare: false }}>{(args) => <Counsellors {...args} />}</OwnerPage>;
}
