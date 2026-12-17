"use client";

import { useState } from "react";
import Link from "next/link";
import { Segmented } from "@/components/reports/FilterBar";
import BreakdownBars from "@/components/owner/BreakdownBars";
import DownloadButton from "@/components/owner/DownloadButton";
import OwnerPage from "@/components/owner/OwnerPage";
import Updated from "@/components/owner/Updated";
import useOwnerData from "@/components/owner/useOwnerData";
import { TargetTable } from "@/components/owner/sales/AgentTabs";
import { AgentName, agentHref, moreClass, teamHref } from "@/components/owner/sales/salesUi";
import { EmptyState, ErrorState, Panel, Skeleton, inputClass, table } from "@/components/ui";
import { todayISTKey } from "@/lib/dates";
import { formatCount, formatPercent } from "@/lib/owner/format";
import useCrmData from "@/lib/useCrmData";

const METRICS = [{ value: "converted", label: "Converted" }, { value: "revenue", label: "Money earned" }, { value: "conversionRate", label: "Conversion %" }, { value: "appointments", label: "Appointments" }];
const FORMAT = { revenue: "money", conversionRate: "percent" };

// 0–10, 10–20 … 90–100: agents by conversion %.
function Histogram({ agents }) {
  const bins = Array.from({ length: 10 }, (_, i) => ({ label: `${i * 10}–${i * 10 + 10}%`, agents: agents.filter((a) => Math.min(9, Math.floor(a.conversionRate / 10)) === i) }));
  const max = Math.max(...bins.map((b) => b.agents.length), 1);
  if (!agents.length) return <EmptyState title="No agent has enough appointments yet" className="py-8" />;
  return (
    <ul className="space-y-1.5">
      {bins.map((b) => (
        <li key={b.label} className="grid grid-cols-[4.5rem_minmax(0,1fr)] items-center gap-3 text-[13px]" title={b.agents.map((a) => a.name).join(", ")}>
          <span className="text-right tabular-nums text-gray-500">{b.label}</span>
          <span className="flex items-center gap-2"><span className="h-5 rounded bg-indigo-500" style={{ width: `${(b.agents.length / max) * 70}%` }} aria-hidden /><span className="tabular-nums text-gray-900">{b.agents.length}</span><span className="min-w-0 truncate text-xs text-gray-500">{b.agents.length > 0 && b.agents.length <= 3 && b.agents.map((a) => a.name).join(", ")}</span></span>
        </li>
      ))}
    </ul>
  );
}

function Cohort({ cohort }) {
  const [all, setAll] = useState(false);
  if (!cohort.rows.length) return <EmptyState title="No converted patients in these months" className="py-8" />;
  const max = Math.max(...cohort.rows.flatMap((r) => Object.values(r.months)), 1);
  return (
    <>
      <div className={table.wrap}>
        <table className={table.table}>
          <thead className={table.thead}><tr><th scope="col" className={table.th}>Agent</th>{cohort.months.map((m) => <th key={m.key} scope="col" className={table.thNum}>{m.label}</th>)}<th scope="col" className={table.thNum}>Total</th></tr></thead>
          <tbody className={table.tbody}>
            {(all ? cohort.rows : cohort.rows.slice(0, 20)).map((r) => (
              <tr key={r.id} className={table.tr}>
                <td className={table.td}><AgentName r={r} /></td>
                {/* light shades only, so the number stays readable */}
                {cohort.months.map((m) => <td key={m.key} className={table.tdNum} style={r.months[m.key] ? { background: `color-mix(in srgb, var(--color-indigo-500) ${Math.round(6 + (r.months[m.key] / max) * 34)}%, transparent)` } : undefined}>{r.months[m.key] || "·"}</td>)}
                <td className={`${table.tdNum} font-medium`}>{formatCount(r.total)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {cohort.rows.length > 20 && <button type="button" onClick={() => setAll((a) => !a)} className={`${moreClass} px-4 py-3`}>{all ? "Show fewer" : `Show all ${cohort.rows.length}`}</button>}
    </>
  );
}

// Every agent's and team leader's target of a month, worst against the pace first.
function TargetsBoard() {
  const [ym, setYm] = useState(() => todayISTKey().slice(0, 7));
  const [year, month] = ym.split("-").map(Number);
  const { data, error, isLoading, mutate } = useCrmData(`/api/owner/targets?year=${year}&month=${month}`, { keepPreviousData: false });
  const rows = (data?.data?.rows || []).filter((r) => r.scope === "tl" || r.scope === "agent").map((r) => ({ ...r, who: r.scope === "tl" ? `${r.name} (team)` : r.name })).sort((a, b) => (a.achievement ?? 0) - (b.achievement ?? 0) || a.who.localeCompare(b.who));
  return (
    <Panel flush title="Targets" description="Agents and team leaders, furthest behind first"
      actions={<><input type="month" aria-label="Month" value={ym} max={todayISTKey().slice(0, 7)} onChange={(e) => e.target.value && setYm(e.target.value)} className={inputClass(false, "w-40")} /><DownloadButton dataset="salesDept.targets" extra={{ year, month }} /><Link href="/owner/settings" className={moreClass}>Set targets</Link></>}>
      {error ? <ErrorState description={error.message} onRetry={() => mutate()} /> : isLoading ? <Skeleton className="m-4 h-32" /> : <TargetTable who rows={rows} empty="No agent or team leader targets set for this month" />}
    </Panel>
  );
}

function Performance({ filters }) {
  const { data: d, meta, error, isLoading, refreshing, refresh } = useOwnerData("/api/owner/sales-dept/performance", filters);
  const [metric, setMetric] = useState("converted");
  if (error) return <ErrorState description={error.message} onRetry={refresh} />;
  if (isLoading || !d) return <Skeleton className="h-96" />;
  const rate = metric === "conversionRate";
  const enough = (r) => r.conversionRate !== null && r.appointments >= d.minAppointments;
  const board = (rows, href, name) => rows.filter((r) => (rate ? enough(r) : r[metric])).sort((a, b) => b[metric] - a[metric]).map((r) => ({ key: r.id || r.key, label: name(r), value: r[metric], href: href(r), note: rate ? `${formatCount(r.converted)} of ${formatCount(r.consulted)} who came` : `${formatCount(r.appointments)} appointments · ${formatPercent(r.conversionRate)} conversion` }));
  // A share of percentages means nothing: total 0 hides it.
  const bars = (rows) => <BreakdownBars rows={rows} format={FORMAT[metric] || "count"} total={rate ? 0 : undefined} top={10} />;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3"><Segmented label="Rank by" options={METRICS} value={metric} onChange={setMetric} /><Updated meta={meta} onRefresh={refresh} busy={refreshing} /></div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Agents" description={rate ? `At least ${d.minAppointments} appointments` : undefined}>{bars(board(d.agents, (r) => agentHref(r.id), (r) => r.name))}</Panel>
        <Panel title="Team leaders" description={rate ? `At least ${d.minAppointments} appointments` : undefined}>{bars(board(d.teams.filter((t) => !t.noTl), (r) => teamHref(r.key), (r) => r.tl))}</Panel>
      </div>
      <TargetsBoard />
      <Panel flush title="Converted per month" description="Last 6 months up to the period's end, by visit month; darker = more"><Cohort cohort={d.cohort} /></Panel>
      <Panel title="How agents' conversion is spread" description={`Agents with at least ${d.minAppointments} appointments in the period`}><Histogram agents={d.agents.filter(enough)} /></Panel>
    </div>
  );
}

export default function PerformancePage() {
  return <OwnerPage title="Performance" description="Agent and team performance over time." filterBar={{ compare: false }}>{({ filters }) => <Performance filters={filters} />}</OwnerPage>;
}
