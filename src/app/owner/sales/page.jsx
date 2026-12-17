"use client";

import Link from "next/link";
import KpiCard, { KpiGrid } from "@/components/owner/KpiCard";
import OwnerPage from "@/components/owner/OwnerPage";
import TrendChart from "@/components/owner/TrendChart";
import Updated from "@/components/owner/Updated";
import useOwnerData, { ownerUrl } from "@/components/owner/useOwnerData";
import { AgentName, AlertList, BRANCH_NOTE, MiniTable, TargetPill, linkClass, metricFormat, moreClass, teamHref } from "@/components/owner/sales/salesUi";
import { ErrorState, Panel, Skeleton } from "@/components/ui";
import { formatMoney, formatValue } from "@/lib/owner/format";

const rupees = (n) => formatMoney(Math.round(n || 0));
const NUMBERS = [{ key: "converted", label: "Converted", format: "count" }, { key: "conversionRate", label: "Conversion", format: "percent" }, { key: "revenue", label: "Money earned", format: "money", render: (r) => rupees(r.revenue) }];
const achieved = { key: "achievement", label: "Target", format: "percent" };

function Overview({ filters }) {
  const { data: d, meta, error, isLoading, refreshing, refresh } = useOwnerData("/api/owner/sales-dept/overview", filters);
  if (error) return <ErrorState description={error.message} onRetry={refresh} />;
  const t = d?.total, was = (k) => (d?.previous ? d.previous[k] : undefined), go = (path, extra) => ownerUrl(path, filters, extra), ct = d?.companyTarget;
  const agent = { key: "name", label: "Agent", render: (r) => <AgentName r={r} /> };
  return (
    <>
      <div className="mb-3 flex items-center justify-between gap-3 text-xs text-gray-500"><span>Patients brought by agents. {BRANCH_NOTE}.</span><Updated meta={meta} onRefresh={refresh} busy={refreshing} /></div>
      <KpiGrid className="mb-5">
        <KpiCard label="Patients brought" info="Patients added in the period (by the day they were added) with an agent recorded." value={t?.patientsAdded} previous={was("patientsAdded")} loading={isLoading} href={go("/owner/sales/patients", { dateField: "createdAt" })} />
        <KpiCard definitionId="appointments" value={t?.appointments} previous={was("appointments")} loading={isLoading} href={go("/owner/sales/patients")} />
        <KpiCard definitionId="consulted" value={t?.consulted} previous={was("consulted")} loading={isLoading} />
        <KpiCard definitionId="converted" value={t?.converted} previous={was("converted")} loading={isLoading} href={go("/owner/sales/agents")} />
        <KpiCard definitionId="conversionRate" format="percent" value={t?.conversionRate} previous={was("conversionRate")} loading={isLoading} />
        <KpiCard label="Money from agents' patients" info="Money paid in the period by patients an agent brought, whenever they first came." format="money" value={t?.revenue} previous={was("revenue")} loading={isLoading} href={go("/owner/sales/agents")}
          note={d && [`Direct clinic ${rupees(d.direct.revenue)} · Nobody recorded ${rupees(d.unattributed.revenue)}`, ...(d.otherStaff.revenue ? [`Other staff ${rupees(d.otherStaff.revenue)}`] : [])]} />
        <KpiCard label="Company target achieved" info="The whole company's monthly target (converted if set, else money earned), agents or not, at every branch." format="percent" value={ct?.achievement ?? null} loading={isLoading} href="/owner/settings"
          note={d && (ct ? `${formatValue(Math.round(ct.actual), metricFormat(ct.metric))} of ${formatValue(ct.target, metricFormat(ct.metric))} ${ct.metricLabel.toLowerCase()} · month gone ${ct.pace}%` : d.targetMonth ? "No company target set" : "Choose This month or Last month")} />
      </KpiGrid>
      {isLoading ? <Skeleton className="h-96" /> : (
        <>
          <div className="mb-5 grid gap-4 xl:grid-cols-3">
            <Panel title="Converted per day" description="Agents' patients by visit date, with conversion %" className="xl:col-span-2">
              <TrendChart label="Converted per day" format="count" data={d.trend.map((r) => ({ bucket: r.key, converted: r.converted, rate: r.conversionRate }))} series={[{ key: "converted", label: "Converted" }, { key: "rate", label: "Conversion %", type: "line", right: true, format: "percent" }]} />
            </Panel>
            <Panel title="Needs attention" flush actions={<Link href="/owner/alerts?department=sales" className={moreClass}>All alerts</Link>}><AlertList alerts={d.alerts} /></Panel>
          </div>
          <div className="grid gap-4 xl:grid-cols-3">
            <Panel flush title="Top teams" description="By money earned" actions={<Link href={go("/owner/sales/teams")} className={moreClass}>All teams</Link>}>
              <MiniTable rows={d.teams} empty="No team leaders recorded" columns={[{ key: "tl", label: "Team leader", render: (r) => <Link href={go(teamHref(r.key))} className={linkClass}>{r.tl}</Link> }, ...NUMBERS, ...(d.teams.some((r) => r.target) ? [achieved] : [])]} />
            </Panel>
            <Panel flush title="Top agents" description="By money earned" actions={<Link href={go("/owner/sales/agents")} className={moreClass}>All agents</Link>}><MiniTable rows={d.agents} columns={[agent, ...NUMBERS]} /></Panel>
            {d.hasTargets
              ? <Panel flush title="Agents below target" description="More than 20 points behind the month"><MiniTable rows={d.weak} empty="No agent is behind" columns={[agent, achieved, { key: "targetStatus", label: "Status", render: (r) => <TargetPill status={r.targetStatus} /> }]} /></Panel>
              : <Panel flush title="Lowest conversion" description="Agents with at least 10 appointments"><MiniTable rows={d.weak} empty="No agent has 10 appointments yet" columns={[agent, { key: "appointments", label: "Appointments", format: "count" }, ...NUMBERS.slice(0, 2)]} /></Panel>}
          </div>
        </>
      )}
    </>
  );
}

export default function SalesPage() {
  return <OwnerPage title="Sales" description="The sales team: who brings patients, and how they convert.">{({ filters }) => <Overview filters={filters} />}</OwnerPage>;
}
