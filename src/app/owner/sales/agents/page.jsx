"use client";

import OwnerPage from "@/components/owner/OwnerPage";
import OwnerTable from "@/components/owner/OwnerTable";
import { FilterChip, FilterSearch, FilterSelect } from "@/components/owner/TableFilters";
import { BRANCH_NOTE, FIGURES, targetText } from "@/components/owner/sales/salesUi";
import useOwnerData from "@/components/owner/useOwnerData";
import { Badge } from "@/components/ui";
import { formatCount } from "@/lib/owner/format";

const COLUMNS = [
  { key: "name", label: "Agent", sort: true }, { key: "employeeId", label: "Emp ID" }, { key: "branch", label: "Branch", sort: true }, { key: "tl", label: "Team leader", sort: true, render: (r) => r.tl || "—" },
  { key: "active", label: "Status", render: (r) => <Badge tone={r.active ? "green" : "gray"}>{r.active ? "Active" : "Left"}</Badge> },
  ...FIGURES, { key: "avgPerConverted", label: "Per converted", format: "money", sort: true },
  { key: "target", label: "Target", render: targetText }, { key: "achievement", label: "Achieved", format: "percent", sort: true },
];
const KEYS = ["tl", "manager", "status", "belowTarget", "noPatientsDays", "q"];

function Agents({ filters, setFilters, params }) {
  const extra = Object.fromEntries(KEYS.map((k) => [k, params.get(k) || ""]));
  const { data: all } = useOwnerData("/api/owner/sales-dept/agents", filters, { pageSize: 1, withOptions: 1 }); // the filters' choices
  const days = extra.noPatientsDays;
  return (
    <OwnerTable id="sales-agents" views title="Agents" description={`Active agents, and those who left with figures in the period. ${BRANCH_NOTE}.`} path="/api/owner/sales-dept/agents" filters={filters} extra={extra} columns={COLUMNS}
      defaultSort={{ key: "revenue", dir: "desc" }} rowHref={(r) => `/owner/sales/agents/${r.id}`} download={{ dataset: "salesDept.agents" }} pageSize={50} emptyTitle="No agents match these filters"
      summary={(d) => `${formatCount(d.total)} agents${d.targetMonth && !d.hasTargets ? " · no agent targets set for this month" : ""}`} totals={(d) => ({ ...d.totals, revenue: Math.round(d.totals.revenue) })}
      controls={
        <>
          <FilterSearch value={extra.q} onChange={(q) => setFilters({ q })} placeholder="Name, ID or phone" />
          <FilterSelect label="Team leader" value={extra.tl} options={all?.options.tls} onChange={(tl) => setFilters({ tl })} />
          {all?.options.managers.length > 0 && <FilterSelect label="Manager" value={extra.manager} options={all.options.managers} onChange={(manager) => setFilters({ manager })} />}
          <FilterSelect label="Status" value={extra.status} options={[{ value: "active", label: "Active" }, { value: "left", label: "Left" }]} onChange={(status) => setFilters({ status })} />
          {all?.hasTargets && <label className="inline-flex items-center gap-2 text-[13px] text-gray-600"><input type="checkbox" checked={!!extra.belowTarget} onChange={(e) => setFilters({ belowTarget: e.target.checked ? "1" : "" })} className="h-4 w-4 rounded border-gray-300 accent-indigo-600" />Below target</label>}
          {days && <FilterChip onClear={() => setFilters({ noPatientsDays: "" })}>Added no patient in {days} days</FilterChip>}
        </>
      } />
  );
}

export default function AgentsPage() {
  return <OwnerPage title="Agents" description="Every sales agent's numbers." filterBar={{ compare: false }}>{(args) => <Agents {...args} />}</OwnerPage>;
}
