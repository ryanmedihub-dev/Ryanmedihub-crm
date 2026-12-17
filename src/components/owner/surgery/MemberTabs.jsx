"use client";

import KpiCard, { KpiGrid } from "@/components/owner/KpiCard";
import { Ready } from "@/components/owner/sales/AgentTabs";
import { MiniTable } from "@/components/owner/sales/salesUi";
import { Panel } from "@/components/ui";
import { formatBucket, formatCount, formatDate } from "@/lib/owner/format";
import { MemberName } from "./surgeryUi";

// The surgery lens of a staff file (StaffProfile): agent = useOwnerData of /api/owner/surgery-dept/team/<id>.
export function MemberTiles({ agent }) {
  const d = agent.data, f = d?.figures, loading = agent.isLoading;
  return (
    <>
      <KpiGrid>
        <KpiCard label="Surgeries" info="Surgeries in the period with them in the OT team, up to today." value={f?.surgeries} loading={loading} />
        <KpiCard label="Grafts in their surgeries" info="Grafts implanted by the whole team in those surgeries." value={f?.grafts} loading={loading} note={f && `recorded on ${formatCount(f.withGrafts)} of ${formatCount(f.surgeries)}`} />
        <KpiCard label="Average grafts" info="Per surgery with grafts recorded." value={f?.avgGrafts} loading={loading} />
        <KpiCard label="Last surgery" info="Their latest surgery, whatever the period." format="date" value={f?.last} loading={loading} />
      </KpiGrid>
      <Panel flush title="Surgeries by role in the team" description="In the period. One person can fill two roles in the same surgery">
        <Ready agent={agent}>{(x) => <MiniTable rows={x.slots.filter((s) => s.count)} columns={[{ key: "label", label: "Role" }, { key: "count", label: "Surgeries", format: "count" }]} />}</Ready>
      </Panel>
    </>
  );
}

const SHADE = ["bg-gray-100 text-gray-700", "bg-indigo-100 text-indigo-900", "bg-indigo-300 text-indigo-950", "bg-indigo-500 text-white", "bg-indigo-700 text-white"];
function Heatmap({ weeks }) {
  return (
    <div className="overflow-x-auto">
      <table className="border-separate border-spacing-1 text-xs tabular-nums">
        <thead><tr><th scope="col" className="pr-3 text-left font-medium text-gray-500">Week</th>{["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => <th key={d} scope="col" className="w-10 font-medium text-gray-500">{d}</th>)}<th scope="col" className="pl-3 text-right font-medium text-gray-500">Total</th></tr></thead>
        <tbody>
          {weeks.map((w) => (
            <tr key={w.start}>
              <th scope="row" className="whitespace-nowrap pr-3 text-left font-normal text-gray-600">{formatBucket(w.start, "week")}</th>
              {w.days.map((d) => <td key={d.day} title={`${formatBucket(d.day)}: ${d.count}`} className={`h-8 w-10 rounded text-center ${d.future ? "text-transparent" : SHADE[Math.min(d.count, 4)]}`}>{d.future ? "" : d.count}</td>)}
              <td className="pl-3 text-right font-medium text-gray-900">{w.total}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function MemberTab({ tab, agent }) {
  return (
    <Ready agent={agent}>
      {(d) => tab === "workload"
        ? <Panel title="Surgeries per day" description={`Last 12 weeks, whatever the period. Last surgery: ${formatDate(d.figures.last)}`}><Heatmap weeks={d.weeks} /></Panel>
        : <Panel flush title="Who they work with most" description="Surgeries in the period with both in the team"><MiniTable rows={d.coworkers} columns={[{ key: "name", label: "Name", render: (r) => <MemberName r={{ ...r, active: true }} /> }, { key: "count", label: "Surgeries together", format: "count" }, { key: "as", label: "Their role" }]} /></Panel>}
    </Ready>
  );
}
