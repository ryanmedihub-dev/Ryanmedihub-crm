"use client";

import { Fragment, useState } from "react";
import Link from "next/link";
import { ChevronDown, ChevronRight } from "lucide-react";
import DownloadButton from "@/components/owner/DownloadButton";
import OwnerPage from "@/components/owner/OwnerPage";
import OwnerTabs from "@/components/owner/OwnerTabs";
import Updated from "@/components/owner/Updated";
import useOwnerData, { ownerUrl } from "@/components/owner/useOwnerData";
import { AgentName, BRANCH_NOTE, TargetPill, linkClass, teamHref } from "@/components/owner/sales/salesUi";
import { EmptyState, ErrorState, Panel, Skeleton, table } from "@/components/ui";
import { formatCount, formatMoney, formatPercent } from "@/lib/owner/format";

const rupees = (n) => formatMoney(Math.round(n || 0));
const add = (rows, k) => rows.reduce((t, r) => t + r[k], 0);
// Teams under their manager, biggest first; teams with no manager recorded come last.
const byManager = (teams) => {
  const m = new Map();
  for (const t of teams) m.set(t.manager, [...(m.get(t.manager) || []), t]);
  return [...m].map(([manager, list]) => ({ key: manager || "none", label: manager || "No manager recorded", none: !manager, teams: list, revenue: add(list, "revenue"), converted: add(list, "converted"), consulted: add(list, "consulted"), appointments: add(list, "appointments"), size: add(list, "size") }))
    .sort((a, b) => a.none - b.none || b.revenue - a.revenue);
};
const useOpen = (initial) => { const [set, setSet] = useState(new Set()); return [(k) => set.has(k) !== initial, (k) => setSet((s) => { const n = new Set(s); if (!n.delete(k)) n.add(k); return n; })]; };
const Toggle = ({ open, label, onClick }) => { const I = open ? ChevronDown : ChevronRight; return <button type="button" aria-expanded={open} aria-label={`${open ? "Hide" : "Show"} ${label}`} onClick={onClick} className="mr-1 inline-flex rounded p-0.5 text-gray-500 hover:bg-gray-100"><I className="h-4 w-4" aria-hidden /></button>; };

function List({ groups, filters }) {
  const [isOpen, toggle] = useOpen(true);
  const cells = (r) => [formatCount(r.size), formatCount(r.appointments), formatCount(r.consulted), formatCount(r.converted), formatPercent(r.conversionRate), rupees(r.revenue)];
  return (
    <div className={table.wrap}>
      <table className={table.table}>
        <thead className={table.thead}><tr><th scope="col" className={table.th}>Team leader</th>{["Active agents", "Appointments", "Came", "Converted", "Conversion", "Money earned", "Target"].map((h) => <th key={h} scope="col" className={table.thNum}>{h}</th>)}<th scope="col" className={table.th}>Status</th></tr></thead>
        <tbody className={table.tbody}>
          {groups.map((g) => (
            <Fragment key={g.key}>
              <tr className="bg-gray-50 font-medium text-gray-900">
                <td className={table.td}><Toggle open={isOpen(g.key)} label={g.label} onClick={() => toggle(g.key)} />{g.label}</td>
                {cells({ ...g, conversionRate: g.consulted ? Math.round((g.converted / g.consulted) * 1000) / 10 : null }).map((c, i) => <td key={i} className={table.tdNum}>{c}</td>)}<td /><td />
              </tr>
              {isOpen(g.key) && g.teams.map((t) => (
                <tr key={t.key} className={table.tr}>
                  <td className={`${table.td} pl-10`}><Link href={ownerUrl(teamHref(t.key), filters)} className={linkClass}>{t.tl}</Link>{t.left > 0 && <span className="ml-1.5 text-xs text-gray-500">+{t.left} left</span>}</td>
                  {cells(t).map((c, i) => <td key={i} className={table.tdNum}>{c}</td>)}<td className={table.tdNum}>{formatPercent(t.achievement)}</td><td className={table.td}><TargetPill status={t.targetStatus} /></td>
                </tr>
              ))}
            </Fragment>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Tree({ groups, filters }) {
  const [isOpen, toggle] = useOpen(false);
  const figures = (r) => <span className="ml-auto shrink-0 tabular-nums text-gray-600">{formatCount(r.converted)} converted · {rupees(r.revenue)}</span>;
  return (
    <ul className="space-y-4 p-4">
      {groups.map((g) => (
        <li key={g.key}>
          <p className="flex items-center gap-3 rounded-lg bg-gray-50 px-3 py-2 text-sm font-medium text-gray-900">{g.label}{figures(g)}</p>
          <ul className="ml-4 border-l border-gray-200 pl-4">
            {g.teams.map((t) => (
              <li key={t.key} className="mt-1.5">
                <p className="flex items-center gap-1 rounded-lg px-2 py-1.5 text-[13px] hover:bg-gray-50"><Toggle open={isOpen(t.key)} label={`${t.tl}'s agents`} onClick={() => toggle(t.key)} /><Link href={ownerUrl(teamHref(t.key), filters)} className={linkClass}>{t.tl}</Link><span className="text-gray-500">{formatCount(t.members.length)}</span>{figures(t)}</p>
                {isOpen(t.key) && <ul className="ml-4 border-l border-gray-200 pl-4">{t.members.map((a) => <li key={a.id} className="flex items-center gap-3 px-2 py-1 text-[13px]"><span className="min-w-0 truncate"><AgentName r={a} /></span>{figures(a)}</li>)}</ul>}
              </li>
            ))}
          </ul>
        </li>
      ))}
    </ul>
  );
}

function Teams({ filters, setFilters, params }) {
  const { data: d, meta, error, isLoading, refreshing, refresh } = useOwnerData("/api/owner/sales-dept/org", filters, { withAgents: 1 });
  const view = params.get("view") === "tree" ? "tree" : "list";
  const groups = d ? byManager(d.rows) : [], none = d?.rows.find((t) => t.noTl);
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <OwnerTabs label="View" tabs={[{ value: "list", label: "List" }, { value: "tree", label: "Tree" }]} value={view} onChange={(v) => setFilters({ view: v === "list" ? "" : v })} />
        <Updated meta={meta} onRefresh={refresh} busy={refreshing} />
      </div>
      <Panel flush title="Teams" description={`Each team is the sum of its agents, including those who left with figures in the period. ${BRANCH_NOTE}.`} actions={<DownloadButton dataset="salesDept.teams" filters={filters} />}>
        {error ? <ErrorState description={error.message} onRetry={refresh} /> : isLoading ? <Skeleton className="m-4 h-72" /> : !groups.length ? <EmptyState title="No agents in this period" /> : view === "tree" ? <Tree groups={groups} filters={filters} /> : <List groups={groups} filters={filters} />}
      </Panel>
      {d && (none || d.mismatches > 0) && (
        <p className="mt-2 text-xs text-gray-500">
          {none && `${formatCount(none.size)} active agents have no team leader on their staff record; they are shown together. `}
          {d.mismatches > 0 && `${formatCount(d.mismatches)} agents have a different manager on their staff record than their team leader's.`}
        </p>
      )}
    </>
  );
}

export default function TeamsPage() {
  return <OwnerPage title="Teams" description="Team leaders and their agents." filterBar={{ compare: false }}>{(args) => <Teams {...args} />}</OwnerPage>;
}
