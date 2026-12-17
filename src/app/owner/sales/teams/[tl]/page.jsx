"use client";

import Link from "next/link";
import { use } from "react";
import { ArrowLeft } from "lucide-react";
import BreakdownBars from "@/components/owner/BreakdownBars";
import KpiCard, { KpiGrid } from "@/components/owner/KpiCard";
import OwnerFilterBar from "@/components/owner/OwnerFilterBar";
import { useRegisterRecord } from "@/components/owner/OwnerNav";
import OwnerTable from "@/components/owner/OwnerTable";
import OwnerTabs from "@/components/owner/OwnerTabs";
import TrendChart from "@/components/owner/TrendChart";
import Updated from "@/components/owner/Updated";
import useOwnerData, { ownerUrl } from "@/components/owner/useOwnerData";
import useOwnerFilters from "@/components/owner/useOwnerFilters";
import { TargetTable } from "@/components/owner/sales/AgentTabs";
import { AgentName, AlertList, FIGURES, Funnel, MiniTable, PATIENTS, agentHref, moreClass, targetText } from "@/components/owner/sales/salesUi";
import { Badge, EmptyState, ErrorState, Page, Panel, Skeleton } from "@/components/ui";
import { formatCount, formatPercent } from "@/lib/owner/format";

const TABS = [["team", "Team"], ["performance", "Performance"], ["patients", "Patients"], ["targets", "Targets"]].map(([value, label]) => ({ value, label }));
const AGENTS = [{ key: "name", label: "Agent", render: (r) => <AgentName r={r} /> }, { key: "employeeId", label: "Emp ID" }, { key: "branch", label: "Branch" }, ...FIGURES, { key: "target", label: "Target", render: targetText }, { key: "achievement", label: "Achieved", format: "percent" }];

function Section({ tab, d, filters }) {
  if (tab === "team") return <Panel flush title="Agents" description="By money earned"><MiniTable rows={d.members} columns={AGENTS} /></Panel>;
  if (tab === "performance") return (
    <div className="space-y-4">
      <Panel title="Converted per day" description="By visit date">
        <TrendChart label="Converted per day" format="count" data={d.trend.map((r) => ({ bucket: r.key, appointments: r.appointments, converted: r.converted }))} series={[{ key: "appointments", label: "Appointments", color: "#93c5fd" }, { key: "converted", label: "Converted", color: "#2563eb" }]} />
      </Panel>
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Patient journey"><Funnel f={d.funnel} /></Panel>
        <Panel title="Money earned by agent"><BreakdownBars rows={d.members.filter((m) => m.revenue).map((m) => ({ key: m.id, label: m.name, value: m.revenue, href: agentHref(m.id), note: `${formatCount(m.converted)} converted` }))} /></Panel>
      </div>
    </div>
  );
  if (tab === "patients") return <OwnerTable id="sales-team-patients" title="Patients brought by the team" description="Visit date in the period" path="/api/owner/patients/list" filters={filters} extra={{ tl: d.key }} defaultSort={{ key: "visitDate", dir: "desc" }} columns={PATIENTS} download={{ dataset: "salesDept.patients" }} summary={(x) => `${formatCount(x.total)} patients`} />;
  return (
    <Panel flush title="Targets" description="The team's, then each agent's" actions={<Link href="/owner/settings" className={moreClass}>Set targets</Link>}>
      <TargetTable who rows={d.targets} empty={d.targetMonth ? "No targets set for this team or its agents" : "Targets are monthly: choose This month or Last month"} />
    </Panel>
  );
}

export default function TeamPage({ params }) {
  const tl = decodeURIComponent(use(params).tl);
  const [filters, setFilters, { ready, params: q }] = useOwnerFilters("thisMonth");
  const { data: d, meta, error, isLoading, refreshing, refresh } = useOwnerData(ready ? `/api/owner/sales-dept/teams/${encodeURIComponent(tl)}` : null, filters);
  useRegisterRecord(d && { type: "teamLeader", id: d.key, label: d.tl });
  const tab = TABS.some((t) => t.value === q.get("tab")) ? q.get("tab") : "team";
  return (
    <Page>
      <Link href={ownerUrl("/owner/sales/teams", filters)} className="mb-4 inline-flex items-center gap-1.5 text-[13px] text-gray-500 hover:text-gray-900"><ArrowLeft className="h-4 w-4" aria-hidden />Teams</Link>
      <header className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2"><h1 className="text-xl font-semibold tracking-tight text-gray-900">{d?.tl || "Team"}</h1>{d && !d.noTl && <Badge tone="gray">Team leader</Badge>}</div>
          {d && <p className="mt-1 text-sm text-gray-600">{formatCount(d.size)} active agents{d.left > 0 && ` · ${formatCount(d.left)} left`} · Manager: {d.manager || "not recorded"}{d.branches.length > 0 && ` · ${d.branches.join(", ")}`}</p>}
        </div>
        <Updated meta={meta} onRefresh={refresh} busy={refreshing} />
      </header>
      <OwnerFilterBar filters={filters} setFilters={setFilters} compare={false} />
      {error ? (error.status === 404 ? <EmptyState title="No team with this leader in the period" /> : <ErrorState description={error.message} onRetry={refresh} />) : !d || isLoading ? <Skeleton className="h-96" /> : (
        <>
          <KpiGrid className="mb-4">
            <KpiCard definitionId="appointments" value={d.appointments} note={`${formatCount(d.consulted)} came`} />
            <KpiCard definitionId="converted" value={d.converted} />
            <KpiCard definitionId="conversionRate" format="percent" value={d.conversionRate} note={`All agents ${formatPercent(d.company.conversionRate)}`} />
            <KpiCard definitionId="byAgent" label="Money earned" format="money" value={d.revenue} />
          </KpiGrid>
          <OwnerTabs label="Section" tabs={TABS} value={tab} onChange={(t) => setFilters({ tab: t === "team" ? "" : t })} className="mb-4" />
          <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_18rem]">
            <div className="min-w-0"><Section tab={tab} d={d} filters={filters} /></div>
            <aside className="space-y-4">
              {d.profileId && <Panel><Link href={`/owner/people/staff/${d.profileId}`} className={moreClass}>{d.tl}&apos;s own staff file</Link></Panel>}
              <Panel title="Open alerts" flush><AlertList alerts={d.alerts} empty="None for this team." /></Panel>
            </aside>
          </div>
        </>
      )}
    </Page>
  );
}
