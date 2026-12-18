"use client";

import Link from "next/link";
import BreakdownBars from "@/components/owner/BreakdownBars";
import KpiCard, { KpiGrid } from "@/components/owner/KpiCard";
import OwnerPage from "@/components/owner/OwnerPage";
import Updated from "@/components/owner/Updated";
import useOwnerData, { ownerUrl } from "@/components/owner/useOwnerData";
import { ErrorState, Panel, Skeleton } from "@/components/ui";
import { DEFINITIONS, ROLE_GROUPS } from "@/lib/owner/definitions";
import { formatCount } from "@/lib/owner/format";

const more = "text-sm font-medium text-blue-700 hover:underline";
const monthName = (m, y) => new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString("en-IN", { month: "long", year: "numeric", timeZone: "UTC" });

function Funnel({ k, filters }) {
  const steps = [["Candidates added", k.candidates], ["Interviewed", k.interviewed], ["Selected", k.selected], ["Joined (made an employee)", k.hired]];
  return (
    <Panel title="Hiring funnel" description="Candidates added in the period, by where they are today" actions={<Link href={ownerUrl("/owner/people/hiring", filters)} className={more}>Hiring →</Link>}>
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

function People({ filters }) {
  const { data: k, meta, error, isLoading, refreshing, refresh } = useOwnerData("/api/owner/hr/overview", filters);
  const prev = k?.previous || {};
  const staff = (extra) => ownerUrl("/owner/people/staff", filters, extra);
  const group = (id) => ROLE_GROUPS.find((g) => g.id === id)?.label || id;
  return (
    <>
      <div className="mb-3 flex justify-end"><Updated meta={meta} onRefresh={refresh} busy={refreshing} /></div>
      {error && <ErrorState className="mb-4" description={error.message} onRetry={refresh} />}
      <KpiGrid className="mb-4 xl:grid-cols-6">
        <KpiCard label="Active staff" info="Active staff now." value={k?.active} loading={isLoading} href={staff({ active: "active" })} />
        <KpiCard label="Joined this month" info={DEFINITIONS.joined.short} value={k?.headcount.joinedThisMonth} loading={isLoading} note={k ? `${formatCount(k.joined)} in the period` : undefined} href={ownerUrl("/owner/people/joiners", filters)} />
        <KpiCard label="Exits" info="Inactive staff whose record last changed in the period; there is no exit date, so this is an approximation." value={k?.exits} previous={prev.exits} goodWhen="down" loading={isLoading} href={ownerUrl("/owner/people/joiners", filters, { tab: "exits" })} />
        <KpiCard label="Open positions" info="Candidates still in process now (applied, interview scheduled or on hold), whenever they were added." value={k?.inProcess} loading={isLoading} href={ownerUrl("/owner/people/hiring", filters)} />
        <KpiCard label="Pending documents" info="Onboardings still waiting for the candidate's documents, now." value={k?.pendingDocs} goodWhen="down" loading={isLoading} href="/owner/people/onboarding?status=DOCS_PENDING" />
        <KpiCard label="Salary pending" info="Salary payables for last month not yet paid, and active staff with a base salary whose salary isn't raised." format="money" goodWhen="down" value={k?.salary.pending} loading={isLoading}
          note={k ? `${monthName(k.salary.month, k.salary.year)}${k.salary.notRaised ? ` · ${formatCount(k.salary.notRaised)} not raised` : ""}` : undefined} href={k ? `/owner/people/payroll?month=${k.salary.month}&year=${k.salary.year}` : undefined} />
      </KpiGrid>
      <div className="mb-4 grid items-start gap-4 lg:grid-cols-3">
        <div className="lg:col-span-2">{k ? <Funnel k={k} filters={filters} /> : <Skeleton className="h-56" />}</div>
        <Panel title="Staff now by role" actions={<Link href={staff({})} className={more}>Directory →</Link>}>
          {!k ? <Skeleton className="h-40" /> : <BreakdownBars format="count" rows={Object.entries(k.headcount.byGroup).map(([g, n]) => ({ key: g, label: group(g), value: n, href: staff({ group: g, active: "active" }) }))} />}
        </Panel>
      </div>
      <Panel title="Staff now by branch">
        {!k ? <Skeleton className="h-40" /> : <BreakdownBars format="count" top={20} rows={Object.entries(k.headcount.byBranch).map(([b, n]) => ({ key: b, label: b, value: n, href: staff({ branch: b, active: "active" }) }))} />}
      </Panel>
    </>
  );
}

export default function PeoplePage() {
  return <OwnerPage title="HR & People" description="Staff, hiring, onboarding and payroll." filterBar={{ compare: false }}>{(args) => <People {...args} />}</OwnerPage>;
}
