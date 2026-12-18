"use client";

import Link from "next/link";
import { useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { Segmented } from "@/components/reports/FilterBar";
import KpiCard, { KpiGrid } from "@/components/owner/KpiCard";
import OwnerPage from "@/components/owner/OwnerPage";
import OwnerTable from "@/components/owner/OwnerTable";
import InfoTip from "@/components/owner/InfoTip";
import OwnerTabs from "@/components/owner/OwnerTabs";
import { FilterSearch, FilterSelect } from "@/components/owner/TableFilters";
import Updated from "@/components/owner/Updated";
import useOwnerData from "@/components/owner/useOwnerData";
import { Badge, EmptyState, ErrorState, Panel, Skeleton, table } from "@/components/ui";
import { DEFINITIONS, ROLE_GROUPS } from "@/lib/owner/definitions";
import { formatCount, formatDate, formatMoney, formatPercent, formatTenure, formatValue } from "@/lib/owner/format";
import { LEADER_OF, columnSetFor } from "@/lib/owner/teamColumns";

const GROUP_LABEL = Object.fromEntries(ROLE_GROUPS.map((g) => [g.id, g.label]));
const SLOT_LABELS = { doctor: "Doctor", seniorTech: "Senior tech", implanterRight: "Implanter R", implanterLeft: "Implanter L", graftingPerson: "Grafting", helper: "Helper" };
const person = (r) => <><Link href={`/owner/people/staff/${r.id}`} className="font-medium text-gray-900 hover:underline">{r.name}</Link>{r.active === false && <Badge className="ml-2">Inactive</Badge>}</>;
// Every column the Team table can show; teamColumns.js picks them per tab.
const COLUMN = {
  name: { label: "Name", sort: true, render: person },
  employeeId: { label: "Emp ID" },
  role: { label: "Role" },
  branch: { label: "Branch" },
  tl: { label: "TL" },
  doj: { label: "Joined", format: "date", sort: true },
  active: { label: "Active", render: (r) => (r.active ? "Yes" : <span className="text-gray-500">Left</span>) },
  baseSalary: { label: "Base salary", format: "money", sort: true },
  tenure: { label: "Tenure", render: (r) => (r.active ? formatTenure(r.doj) : "—") },
  documentsComplete: { label: "Documents", render: (r) => (r.documentsComplete ? <Badge tone="green">Complete</Badge> : <Badge tone="amber">Incomplete</Badge>) },
  patientsAdded: { label: "Patients added", format: "count", sort: true },
  appointments: { label: "Appointments", format: "count", sort: true },
  consulted: { label: "Came", format: "count", sort: true },
  converted: { label: "Converted", format: "count", sort: true },
  conversionRate: { label: "Conv. %", format: "percent", sort: true },
  revenue: { label: "Money earned", format: "money", sort: true },
  counselled: { label: "Counselled", format: "count", sort: true },
  counselConverted: { label: "Converted", format: "count", sort: true },
  counselRate: { label: "Conv. %", format: "percent", sort: true },
  packageValue: { label: "Package value", format: "money", sort: true },
  avgPackage: { label: "Avg package", format: "money", sort: true },
  surgeries: { label: "Surgeries", format: "count", sort: true },
  slots: { label: "By slot", render: (r) => Object.entries(r.bySlot || {}).map(([s, n]) => `${SLOT_LABELS[s]} ${n}`).join(" · ") || "—" },
  grafts: { label: "Grafts implanted", format: "count", sort: true },
  calls: { label: "Calls", render: () => "—" },
};
const columnsFor = (group) => columnSetFor(group).map((key) => ({ key, ...COLUMN[key] }));
const KEYS = ["group", "view", "active", "q", "documents", "joinedBefore"];

function Leaders({ filters, group }) {
  const lead = LEADER_OF[group];
  const { data, error, isLoading } = useOwnerData(lead ? "/api/owner/team/performance" : null, filters, { as: lead?.as, limit: 5 });
  if (!lead) return null;
  return (
    <Panel title={`Top 5 · ${lead.label}`} actions={<a href="#staff" className="text-[13px] font-medium text-indigo-700 hover:underline">View all</a>}>
      {error ? <ErrorState description={error.message} /> : isLoading ? <Skeleton className="h-40" /> : !data.rows.length ? <EmptyState title="Nothing in this period" className="py-6" /> : (
        <ol className="-mx-2">
          {data.rows.map((r, i) => (
            <li key={`${r.id}-${i}`}>
              <Link href={`/owner/people/staff/${r.id}`} className="flex items-baseline justify-between gap-3 rounded-lg px-2 py-1.5 text-[13px] hover:bg-gray-50">
                <span className="min-w-0 truncate text-gray-700"><span className="mr-2 inline-block w-3 tabular-nums text-gray-400">{i + 1}</span>{r.name}<span className="ml-2 text-xs text-gray-400">{r.branch}</span></span>
                <span className="shrink-0 font-medium tabular-nums text-gray-900">{formatValue(lead.format === "money" ? Math.round(r[lead.key]) : r[lead.key], lead.format)}</span>
              </Link>
            </li>
          ))}
        </ol>
      )}
    </Panel>
  );
}

function TlTeams({ filters }) {
  const { data, error, isLoading, refresh } = useOwnerData("/api/owner/team/tl-teams", filters);
  const [open, setOpen] = useState(null);
  if (error) return <Panel><ErrorState description={error.message} onRetry={refresh} /></Panel>;
  if (isLoading) return <Skeleton className="h-64" />;
  if (!data.rows.length) return <Panel><EmptyState title="No team leaders recorded" description="Team leaders come from the TL field on each staff member." /></Panel>;
  return (
    <div className="space-y-3">
      {data.rows.map((t) => (
        <Panel key={t.key} flush>
          <button type="button" aria-expanded={open === t.key} onClick={() => setOpen(open === t.key ? null : t.key)} className="flex w-full flex-wrap items-center gap-x-6 gap-y-2 px-5 py-3.5 text-left hover:bg-gray-50/60">
            <span className="flex min-w-48 items-center gap-2">
              {open === t.key ? <ChevronDown className="h-4 w-4 text-gray-400" aria-hidden /> : <ChevronRight className="h-4 w-4 text-gray-400" aria-hidden />}
              <span><span className="block text-sm font-semibold text-gray-900">{t.tl}</span><span className="block text-xs text-gray-500">{t.size} people{t.manager ? ` · manager ${t.manager}` : ""}</span></span>
            </span>
            {[["Appointments", formatCount(t.appointments)], ["Converted", formatCount(t.converted)], ["Conv. %", formatPercent(t.conversionRate)], ["Money earned", formatMoney(Math.round(t.revenue))]].map(([l, v]) => (
              <span key={l} className="text-[13px]"><span className="block text-xs text-gray-500">{l}</span><span className="font-medium tabular-nums text-gray-900">{v}</span></span>
            ))}
          </button>
          {open === t.key && (
            <div className={`${table.wrap} border-t border-gray-100`}>
              <table className={table.table}>
                <thead className={table.thead}><tr>{["Name", "Branch", "Patients added", "Appointments", "Came", "Converted", "Conv. %", "Money earned"].map((h, i) => <th key={h} scope="col" className={i > 1 ? table.thNum : table.th}>{h}</th>)}</tr></thead>
                <tbody className={table.tbody}>
                  {t.members.map((m) => (
                    <tr key={m.id} className={table.tr}>
                      <td className={table.td}>{person(m)}</td><td className={table.td}>{m.branch}</td>
                      <td className={table.tdNum}>{formatCount(m.patientsAdded)}</td><td className={table.tdNum}>{formatCount(m.appointments)}</td><td className={table.tdNum}>{formatCount(m.consulted)}</td>
                      <td className={table.tdNum}>{formatCount(m.converted)}</td><td className={table.tdNum}>{formatPercent(m.conversionRate)}</td><td className={table.tdNum}>{formatMoney(m.revenue)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
      ))}
    </div>
  );
}

// Under the staff table: staff money + direct clinic + unattributed = Sales money earned.
function MoneyLines({ team, sales }) {
  if (!team || !sales) return null;
  const line = (label, v, id) => <span>{label} <b className="font-medium text-gray-900 tabular-nums">{formatMoney(Math.round(v))}</b>{id && <InfoTip id={id} />}</span>;
  return (
    <p className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 px-1 text-xs text-gray-500">
      {line("Staff's patients", team.revenue)}
      {line(DEFINITIONS.directClinic.label, sales.direct?.revenue || 0, "directClinic")}
      {line("Unattributed", sales.unattributed?.revenue || 0, "unattributed")}
      {line("= Money earned (Sales)", sales.totals.revenue)}
    </p>
  );
}

function Team({ filters, setFilters, params }) {
  const own = Object.fromEntries(KEYS.map((k) => [k, params.get(k) || ""]));
  const group = own.group;
  const listFilters = { active: own.active || "worked", q: own.q, documents: own.documents, joinedBefore: own.joinedBefore };
  const sales = useOwnerData("/api/owner/sales/by-group", filters, { groupBy: "agent" }); // Team money = Sales agent total
  const head = useOwnerData("/api/owner/team/headcount", filters);
  const summary = useOwnerData("/api/owner/team/list", filters, { ...listFilters, pageSize: 1 });
  const now = useOwnerData("/api/owner/team/payroll", filters, { pageSize: 1 }).data; // this month
  const counts = summary.data?.groupCounts;
  const tabs = [{ value: "", label: `All${counts ? ` ${formatCount(Object.values(counts).reduce((a, b) => a + b, 0))}` : ""}` }, ...ROLE_GROUPS.map((g) => ({ value: g.id, label: `${g.label}${counts ? ` ${formatCount(counts[g.id])}` : ""}` }))];
  const t = summary.data?.totals;

  return (
    <>
      <div className="mb-3 flex justify-end"><Updated meta={summary.meta} onRefresh={summary.refresh} busy={summary.refreshing} /></div>
      <KpiGrid className="mb-4 xl:grid-cols-6">
        <KpiCard label="Active staff" info="Staff marked active (merged duplicates aren't counted)." value={head.data?.active} loading={head.isLoading} note={head.data ? `${formatCount(head.data.inactive)} have left` : undefined} />
        <KpiCard label="Joined this month" definitionId="joined" value={head.data?.joinedThisMonth} loading={head.isLoading} />
        <KpiCard label="Patients brought in" info="Appointments in the period of patients who have an agent recorded." value={t?.appointments} loading={summary.isLoading} href="#staff" />
        <KpiCard label="Converted" info="Of those patients, how many have paid something." value={t?.converted} loading={summary.isLoading} href="#staff" />
        <KpiCard label="Salary pending" info="Salary payables for this month not yet paid." format="money" goodWhen="down" value={now?.totals.salary.pending} loading={!now} href="/owner/people/payroll" />
        <KpiCard label="Incentives pending" info="Incentive payables for this month not yet paid." format="money" goodWhen="down" value={now?.totals.incentive.pending} loading={!now} href="/owner/people/payroll" />
      </KpiGrid>

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <OwnerTabs label="Role" tabs={tabs} value={group} onChange={(g) => setFilters({ group: g })} className="max-w-full overflow-x-auto" />
        <Segmented label="View" options={[{ value: "", label: "By person" }, { value: "tl", label: "By TL team" }]} value={own.view} onChange={(view) => setFilters({ view })} />
      </div>

      {own.view === "tl" ? <div className="mb-4"><TlTeams filters={filters} /></div> : (
        <div className="mb-4 grid gap-4 lg:grid-cols-3">
          {LEADER_OF[group] && <Leaders filters={filters} group={group} />}
          <div id="staff" className={`scroll-mt-20 ${LEADER_OF[group] ? "lg:col-span-2" : "lg:col-span-3"}`}>
            <OwnerTable
              key={group || "all"}
              id={`team-${group || "all"}`}
              title={group ? GROUP_LABEL[group] : "All staff"}
              description="Work in the period; branch = the staff member's own branch"
              path="/api/owner/team/list"
              filters={filters}
              extra={{ ...listFilters, roleGroup: group }}
              defaultSort={LEADER_OF[group] ? { key: LEADER_OF[group].key, dir: "desc" } : { key: "name", dir: "asc" }}
              columns={columnsFor(group)}
              download={{ dataset: "team.employees" }}
              emptyTitle="No staff match these filters"
              summary={(d) => `${formatCount(d.total)} people`}
              controls={
                <>
                  <FilterSearch value={own.q} onChange={(q) => setFilters({ q })} placeholder="Name, emp ID or phone" />
                  {own.joinedBefore && <button type="button" onClick={() => setFilters({ joinedBefore: "" })} className="rounded-full bg-blue-50 px-3 py-1 text-xs font-medium text-blue-700 hover:bg-blue-100">Joined before {formatDate(own.joinedBefore)} ×</button>}
                  <FilterSelect label="Documents" allLabel="Any documents" value={own.documents} options={[{ value: "incomplete", label: "Incomplete" }, { value: "complete", label: "Complete" }]} onChange={(documents) => setFilters({ documents })} />
                  <FilterSelect label="Status" allLabel="Active + worked in period" value={own.active === "worked" ? "" : own.active} options={[{ value: "active", label: "Active only" }, { value: "inactive", label: "Left" }, { value: "all", label: "Everyone" }]} onChange={(active) => setFilters({ active })} />
                </>
              }
            />
            {(!group || group === "agents") && <MoneyLines team={t} sales={sales.data} />}
          </div>
        </div>
      )}
    </>
  );
}

export default function TeamPage() {
  return (
    <OwnerPage title="Team" description="Every staff member's work, pay and results." defaultPreset="today">
      {(args) => <Team {...args} />}
    </OwnerPage>
  );
}
