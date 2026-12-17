"use client";

import { useState } from "react";
import Link from "next/link";
import OwnerTable from "@/components/owner/OwnerTable";
import { FilterSelect } from "@/components/owner/TableFilters";
import TrendChart from "@/components/owner/TrendChart";
import { ErrorState, Panel, Skeleton } from "@/components/ui";
import { STATUS_LABELS } from "@/lib/owner/definitions";
import { formatCount, formatValue } from "@/lib/owner/format";
import { Funnel, MiniTable, PATIENTS, TargetPill, metricFormat, moreClass, teamHref } from "./salesUi";

// The sales lens of a staff file (StaffProfile): agent = useOwnerData of /api/owner/sales-dept/agents/<id>.
const STATUSES = Object.entries(STATUS_LABELS).map(([value, label]) => ({ value, label }));
const place = (r) => (r.place ? `${r.place} of ${r.of}` : "—");
const monthLabel = (t) => new Date(Date.UTC(t.year, t.month - 1, 1)).toLocaleDateString("en-IN", { month: "long", year: "numeric", timeZone: "UTC" });

function Ready({ agent, children }) {
  if (agent.error) return <ErrorState description={agent.error.message} onRetry={agent.refresh} />;
  return agent.isLoading || !agent.data ? <Skeleton className="h-40" /> : children(agent.data);
}

// Where they stand among the agents with figures in the period.
export function AgentRail({ agent }) {
  const r = agent.data?.ranks;
  if (!r || (!r.company.revenue.place && !r.company.converted.place)) return null;
  const items = [["Money earned, all agents", place(r.company.revenue)], ["Converted, all agents", place(r.company.converted)], ...(r.team ? [["Money earned, in team", place(r.team.revenue)], ["Converted, in team", place(r.team.converted)]] : [])];
  return (
    <section aria-label="Rank in the period" className="mb-4 flex flex-wrap items-center gap-x-6 gap-y-2 rounded-xl border border-gray-200 bg-white px-4 py-3 text-[13px]">
      <h2 className="font-medium text-gray-900">Rank</h2>
      {items.map(([l, v]) => <span key={l} className="text-gray-500">{l} <span className="font-medium tabular-nums text-gray-900">{v}</span></span>)}
      {r.team && <Link href={teamHref(r.team.key)} className={`${moreClass} ml-auto`}>Team {r.team.name}</Link>}
    </section>
  );
}

export function AgentTargets({ agent }) {
  return (
    <Panel flush title={agent.data ? `Targets, ${monthLabel(agent.data.targetMonth)}` : "Targets"} actions={<Link href="/owner/settings" className={moreClass}>Set targets</Link>}>
      <Ready agent={agent}>{(d) => <TargetTable rows={d.targets} empty="No target set for this agent" />}</Ready>
    </Panel>
  );
}

export function TargetTable({ rows, who, empty }) {
  const f = (r, k) => formatValue(r[k], metricFormat(r.metric));
  return (
    <MiniTable rows={rows} empty={empty} keyOf={(r) => `${r.scope}-${r.scopeId}-${r.metric}`} columns={[
      ...(who ? [{ key: "who", label: "Who" }] : []),
      { key: "metricLabel", label: "Target on" }, { key: "target", label: "Target", format: "count", render: (r) => f(r, "target") }, { key: "actual", label: "Done", format: "count", render: (r) => f(r, "actual") },
      { key: "achievement", label: "Achieved", format: "percent" }, { key: "pace", label: "Month gone", format: "percent" }, { key: "projected", label: "Projected", format: "count", render: (r) => f(r, "projected") },
      { key: "status", label: "Status", render: (r) => <TargetPill status={r.status} /> },
    ]} />
  );
}

export function AgentTab({ tab, id, agent, filters }) {
  const [status, setStatus] = useState("");
  if (tab === "patients") return (
    <OwnerTable id="sales-agent-patients" title="Patients they brought" description="Visit date in the period" path="/api/owner/patients/list" filters={{ ...filters, branch: "All" }} extra={{ agentId: id, status }} defaultSort={{ key: "visitDate", dir: "desc" }}
      columns={PATIENTS.filter((c) => c.key !== "agent" && c.key !== "tl")} download={{ dataset: "salesDept.patients" }} summary={(d) => `${formatCount(d.total)} patients`}
      controls={<FilterSelect label="Status" value={status} options={STATUSES} onChange={setStatus} />} />
  );
  return (
    <Ready agent={agent}>
      {(d) => tab === "funnel" ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <Panel title="Patient journey" description="Patients with a visit date in the period, where they are today"><Funnel f={d.funnel} /></Panel>
          <Panel flush title="By branch">
            <MiniTable rows={d.byBranch} columns={[{ key: "label", label: "Branch" }, { key: "appointments", label: "Appointments", format: "count" }, { key: "consulted", label: "Came", format: "count" }, { key: "converted", label: "Converted", format: "count" }, { key: "convertedRate", label: "Conversion", format: "percent" }]} />
          </Panel>
        </div>
      ) : (
        <div className="space-y-4">
          <Panel title="Patients per month" description="Last 12 months, by visit date">
            <TrendChart label="Patients per month" group="month" format="count" data={d.months.map((m) => ({ bucket: m.key, appointments: m.appointments, converted: m.converted }))} series={[{ key: "appointments", label: "Appointments", color: "#93c5fd" }, { key: "converted", label: "Converted", color: "#2563eb" }]} />
          </Panel>
          <Panel title="Money earned per month" description="Paid in the month by the patients they brought, whenever they first came">
            <TrendChart label="Money earned per month" group="month" data={d.months.map((m) => ({ bucket: m.key, revenue: m.revenue }))} series={[{ key: "revenue", label: "Money earned" }]} />
          </Panel>
        </div>
      )}
    </Ready>
  );
}
