"use client";

import Link from "next/link";
import BreakdownBars from "@/components/owner/BreakdownBars";
import DownloadButton from "@/components/owner/DownloadButton";
import KpiCard, { KpiGrid } from "@/components/owner/KpiCard";
import OwnerPage from "@/components/owner/OwnerPage";
import OwnerTable from "@/components/owner/OwnerTable";
import OwnerTabs from "@/components/owner/OwnerTabs";
import { FilterSearch, FilterSelect } from "@/components/owner/TableFilters";
import Updated from "@/components/owner/Updated";
import useOwnerData from "@/components/owner/useOwnerData";
import { Badge, EmptyState, ErrorState, Panel, Skeleton, table } from "@/components/ui";
import { DEFINITIONS } from "@/lib/owner/definitions";
import { formatCount, formatDate, formatDateTime } from "@/lib/owner/format";

const STATUSES = ["Applied", "Interview Scheduled", "Selected", "Rejected", "On Hold"];
const STATUS_TONE = { Applied: "gray", "Interview Scheduled": "blue", Selected: "green", Rejected: "red", "On Hold": "amber" };
const TABS = [{ value: "", label: "Candidates" }, { value: "onboarding", label: "Onboarding" }, { value: "joiners", label: "Joiners" }];

const CANDIDATE_COLUMNS = [
  { key: "added", label: "Added", format: "date" },
  { key: "name", label: "Name", render: (r) => <span className="font-medium text-gray-900">{r.name}</span> },
  { key: "position", label: "Position" },
  { key: "status", label: "Status", render: (r) => <Badge tone={STATUS_TONE[r.status]}>{r.status}</Badge> },
  { key: "score", label: "Score /10", render: (r) => (r.score === null ? "—" : r.score) },
  { key: "assignedHr", label: "HR person" },
  { key: "source", label: "Source", hidden: true },
  { key: "phone", label: "Phone", hidden: true },
  { key: "interviewDate", label: "Interview", format: "date", hidden: true },
  { key: "expectedSalary", label: "Expected salary", format: "money", hidden: true },
  { key: "finalSalary", label: "Final salary", format: "money", hidden: true },
];
const JOINER_COLUMNS = [
  { key: "doj", label: "Joined", format: "date" },
  { key: "name", label: "Name", render: (r) => <span className="font-medium text-gray-900">{r.name}</span> },
  { key: "role", label: "Role" },
  { key: "branch", label: "Branch" },
  { key: "baseSalary", label: "Base salary", format: "money" },
  { key: "docsComplete", label: "Documents", render: (r) => (r.docsComplete ? <Badge tone="green">Complete</Badge> : <Badge>Not complete</Badge>) },
  { key: "offerLetterIssuedAt", label: "Offer letter", format: "date" },
  { key: "code", label: "Employee ID", hidden: true },
];

function Funnel({ k }) {
  const steps = [["Candidates added", k.candidates], ["Interviewed", k.interviewed], ["Selected", k.selected], ["Joined (made an employee)", k.hired]];
  return (
    <Panel title="Hiring funnel" description="Candidates added in the period, by where they are today">
      <ol className="space-y-3">
        {steps.map(([label, n], i) => (
          <li key={label}>
            <div className="flex items-baseline justify-between text-[13px]"><span className="text-gray-700">{label}</span><span className="font-semibold tabular-nums text-gray-900">{formatCount(n)}{i > 0 && steps[i - 1][1] ? <span className="ml-1.5 font-normal text-gray-500">{Math.round((n / steps[i - 1][1]) * 100)}%</span> : null}</span></div>
            <div className="mt-1 h-2 rounded-full bg-gray-100"><div className="h-2 rounded-full bg-blue-600" style={{ width: `${k.candidates ? Math.max((n / k.candidates) * 100, n ? 1 : 0) : 0}%` }} /></div>
          </li>
        ))}
      </ol>
      <p className="mt-3 text-xs text-gray-500">Dropped: {formatCount(k.rejected)} rejected · {formatCount(k.onHold)} on hold · {formatCount(k.applied)} not interviewed yet.{!k.hired && k.selected ? " Selected candidates are linked to their employee record only when hired through HR onboarding." : ""}</p>
    </Panel>
  );
}

function Groups({ filters, groupBy, title }) {
  const { data, error, isLoading, refresh } = useOwnerData("/api/owner/hr/by-group", filters, { groupBy });
  return (
    <Panel title={title}>
      {error ? <ErrorState description={error.message} onRetry={refresh} /> : isLoading ? <Skeleton className="h-40" />
        : <BreakdownBars format="count" top={8} rows={data.rows.map((r) => ({ key: r.key, label: r.label, value: r.count, note: `${formatCount(r.selected)} selected`, muted: r.key === "none" }))} emptyText="No candidates in this period" />}
    </Panel>
  );
}

function Headcount({ branch }) {
  const { data, isLoading } = useOwnerData("/api/owner/team/headcount", { branch });
  return (
    <Panel title="Staff now" actions={<Link href="/owner/people/staff" className="text-sm font-medium text-blue-700 hover:underline">Team →</Link>}>
      {isLoading || !data ? <Skeleton className="h-24" /> : (
        <>
          <p className="text-[22px] font-semibold tabular-nums text-gray-900">{formatCount(data.active)} <span className="text-sm font-normal text-gray-500">active</span></p>
          <p className="mt-1 text-xs text-gray-500">{formatCount(data.joinedThisMonth)} joined this month · {formatCount(data.inactive)} inactive in all</p>
          <ul className="mt-3 space-y-1 text-[13px]">
            {Object.entries(data.byGroup).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([g, n]) => <li key={g} className="flex justify-between"><span className="text-gray-600">{g}</span><span className="tabular-nums">{formatCount(n)}</span></li>)}
          </ul>
        </>
      )}
    </Panel>
  );
}

function Onboarding({ filters, status, setFilters }) {
  const { data, error, isLoading, refresh } = useOwnerData("/api/owner/hr/onboarding", filters, { status });
  return (
    <Panel title="Onboarding" description="Selected candidates filling in their documents, now" flush actions={<DownloadButton dataset="hr.onboarding" filters={filters} extra={{ status }} />}>
      {error ? <ErrorState description={error.message} onRetry={refresh} /> : isLoading ? <Skeleton className="m-4 h-32" /> : (
        <>
          <div className="flex flex-wrap gap-2 px-4 py-3">
            {data.byStatus.filter((s) => s.count || s.key === status).map((s) => (
              <button key={s.key} type="button" onClick={() => setFilters({ onboarding: s.key === status ? "" : s.key })}
                className={`rounded-lg border px-3 py-1.5 text-[13px] ${s.key === status ? "border-blue-300 bg-blue-50 text-blue-900" : "border-gray-200 bg-white hover:bg-gray-50"}`}>
                {s.label} <span className="font-semibold tabular-nums">{formatCount(s.count)}</span>
              </button>
            ))}
          </div>
          {!data.rows.length ? <EmptyState title="No onboardings" /> : (
            <div className={table.wrap}>
              <table className={table.table}>
                <thead className={table.thead}><tr>{["Name", "Designation", "Branch", "Status", "Documents", "Link expires", "Started"].map((h, i) => <th key={h} scope="col" className={i === 4 ? table.thNum : table.th}>{h}</th>)}</tr></thead>
                <tbody className={table.tbody}>
                  {data.rows.map((o) => (
                    <tr key={o.id} className={table.tr}>
                      <td className={table.td}>{o.employeeId ? <Link href={`/owner/people/staff/${o.employeeId}`} className="font-medium text-gray-900 hover:underline">{o.name}</Link> : <span className="font-medium text-gray-900">{o.name}</span>}</td>
                      <td className={table.td}>{o.designation}</td>
                      <td className={table.td}>{o.branch}</td>
                      <td className={table.td}><Badge tone={o.status === "DOCS_PENDING" ? "amber" : o.status === "CANCELLED" ? "gray" : "green"}>{o.statusLabel}</Badge></td>
                      <td className={table.tdNum}>{o.docsDone} / {o.docsRequired}{o.docsRejected ? <span className="ml-1 text-rose-700">({o.docsRejected} rejected)</span> : null}</td>
                      <td className={table.td}>{o.linkExpires ? formatDateTime(o.linkExpires) : "—"}</td>
                      <td className={table.td}>{formatDate(o.started)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </Panel>
  );
}

function Hr({ filters, setFilters, params }) {
  const tab = params.get("tab") || "";
  const own = { status: params.get("status") || "", q: params.get("q") || "", onboarding: params.get("onboarding") || "" };
  const { data: k, meta, error, isLoading, refreshing, refresh } = useOwnerData("/api/owner/hr/kpis", filters);
  const prev = k?.previous || {};
  return (
    <>
      <div className="mb-3 flex justify-end"><Updated meta={meta} onRefresh={refresh} busy={refreshing} /></div>
      {error && <ErrorState className="mb-4" description={error.message} onRetry={refresh} />}
      <KpiGrid className="mb-4 xl:grid-cols-6">
        <KpiCard label="Candidates" info="Candidates added in the period. Candidates have no branch, so this is for all branches." value={k?.candidates} previous={prev.candidates} loading={isLoading} />
        <KpiCard label="Selected" info="Candidates added in the period whose status is Selected today." value={k?.selected} previous={prev.selected} loading={isLoading} />
        <KpiCard label="Selection rate" info="Selected ÷ candidates who got past 'Applied' (interviewed)." format="percent" value={k?.selectionRate} previous={prev.selectionRate} loading={isLoading} />
        <KpiCard definitionId="joined" info={`${DEFINITIONS.joined.short} Left: inactive staff whose record last changed in the period; there is no exit date, so this is an approximation.`} value={k?.joined} previous={prev.joined} loading={isLoading}
          note={k ? `${formatCount(k.exits)} left (approx.)` : undefined} href="/owner/people?tab=joiners" />
        <KpiCard label="Active staff" info="Active staff now." value={k?.active} loading={isLoading} href="/owner/people/staff" />
        <KpiCard label="Pending documents" info="Onboardings still waiting for the candidate's documents, now." value={k?.pendingDocs} goodWhen="down" loading={isLoading} href="/owner/people?tab=onboarding"
          note={k ? `${formatCount(k.offersIssued)} offer letters issued in the period` : undefined} />
      </KpiGrid>

      <div className="mb-4 grid gap-4 lg:grid-cols-3">
        <div className="lg:col-span-2">{k ? <Funnel k={k} /> : <Skeleton className="h-56" />}</div>
        <Headcount branch={filters.branch} />
      </div>
      <div className="mb-4 grid gap-4 lg:grid-cols-3">
        <Groups filters={filters} groupBy="position" title="By position" />
        <Groups filters={filters} groupBy="source" title="By source" />
        <Groups filters={filters} groupBy="assignedHr" title="By HR person" />
      </div>

      <OwnerTabs label="Tables" tabs={TABS} value={TABS.some((t) => t.value === tab) ? tab : ""} onChange={(t) => setFilters({ tab: t })} className="mb-3" />
      {tab === "onboarding" ? <Onboarding filters={filters} status={own.onboarding} setFilters={setFilters} />
        : tab === "joiners" ? (
          <OwnerTable id="hr-joiners" title="Joiners" description="Date of joining in the period. Click for the employee file." path="/api/owner/hr/joiners" filters={filters} columns={JOINER_COLUMNS}
            download={{ dataset: "hr.joiners" }} summary={(d) => `${formatCount(d.total)} joined`} rowHref={(r) => `/owner/people/staff/${r.id}`} />
        ) : (
          <OwnerTable id="hr-candidates" title="Candidates" description="Added in the period. Hired ones open their employee file." path="/api/owner/hr/candidates" filters={filters}
            extra={{ status: own.status, q: own.q }} columns={CANDIDATE_COLUMNS} download={{ dataset: "hr.candidates", extra: { status: own.status } }} summary={(d) => `${formatCount(d.total)} candidates`}
            rowHref={(r) => (r.hiredEmployeeId ? `/owner/people/staff/${r.hiredEmployeeId}` : null)}
            controls={<>
              <FilterSelect label="Status" allLabel="All statuses" value={own.status} options={STATUSES.map((s) => ({ value: s, label: s }))} onChange={(status) => setFilters({ status })} />
              <FilterSearch value={own.q} onChange={(q) => setFilters({ q })} placeholder="Name, position or phone" />
            </>} />
        )}
    </>
  );
}

export default function HrPage() {
  return (
    <OwnerPage title="HR" description="Hiring, onboarding, joiners and headcount." filterBar={{ compare: false }}>
      {(args) => <Hr {...args} />}
    </OwnerPage>
  );
}
