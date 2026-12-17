"use client";

import OwnerPage from "@/components/owner/OwnerPage";
import OwnerTable from "@/components/owner/OwnerTable";
import { FilterSearch, FilterSelect } from "@/components/owner/TableFilters";
import { BRANCH_NOTE } from "@/components/owner/sales/salesUi";
import { MemberName, SLOT_COLUMNS, memberHref } from "@/components/owner/surgery/surgeryUi";
import { formatCount } from "@/lib/owner/format";

const COLUMNS = [
  { key: "name", label: "Name", sort: true, render: (r) => <MemberName r={r} /> }, { key: "role", label: "Role" }, { key: "branch", label: "Branch", sort: true, render: (r) => (r.placeholder ? "—" : r.branch || "—") },
  { key: "surgeries", label: "Surgeries", format: "count", sort: true }, ...SLOT_COLUMNS.map(([key, label]) => ({ key, label, format: "count", sort: true })), { key: "grafts", label: "Grafts in their surgeries", format: "count", sort: true }, { key: "last", label: "Last surgery", format: "date", sort: true },
];

function Team({ filters, setFilters, params }) {
  const extra = { roleGroup: params.get("roleGroup") || "", status: params.get("status") || "", q: params.get("q") || "" };
  return (
    <OwnerTable id="surgery-team" views title="Surgical team" description={`Active doctors and technicians, and everyone in an OT team in the period. A surgery counts once per person, and once in each role. ${BRANCH_NOTE}.`} path="/api/owner/surgery-dept/team" filters={filters} extra={extra} columns={COLUMNS} pageSize={50}
      defaultSort={{ key: "surgeries", dir: "desc" }} rowHref={(r) => (r.placeholder ? null : memberHref(r.id))} download={{ dataset: "surgery.team" }} emptyTitle="Nobody matches these filters" summary={(d) => `${formatCount(d.total)} people`}
      controls={
        <>
          <FilterSearch value={extra.q} onChange={(q) => setFilters({ q })} placeholder="Name or ID" />
          <FilterSelect label="Group" value={extra.roleGroup} options={[{ value: "doctors", label: "Doctors" }, { value: "technicians", label: "Technicians" }]} onChange={(roleGroup) => setFilters({ roleGroup })} />
          <FilterSelect label="Status" value={extra.status} options={[{ value: "active", label: "Active" }, { value: "left", label: "Left" }]} onChange={(status) => setFilters({ status })} />
        </>
      } />
  );
}

export default function TeamPage() {
  return <OwnerPage title="Surgical team" description="Who did which surgeries." filterBar={{ compare: false }}>{(args) => <Team {...args} />}</OwnerPage>;
}
