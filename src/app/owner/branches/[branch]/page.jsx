"use client";

import Link from "next/link";
import { use } from "react";
import { ArrowLeft } from "lucide-react";
import { SEVERITY, figure } from "@/components/owner/alerts/alertUi";
import BreakdownBars from "@/components/owner/BreakdownBars";
import KpiCard, { KpiGrid } from "@/components/owner/KpiCard";
import OwnerFilterBar from "@/components/owner/OwnerFilterBar";
import { useRegisterRecord } from "@/components/owner/OwnerNav";
import OwnerTable from "@/components/owner/OwnerTable";
import OwnerTabs from "@/components/owner/OwnerTabs";
import StatusBadge from "@/components/owner/StatusBadge";
import TrendChart from "@/components/owner/TrendChart";
import Updated from "@/components/owner/Updated";
import useOwnerData, { ownerUrl } from "@/components/owner/useOwnerData";
import useOwnerFilters from "@/components/owner/useOwnerFilters";
import { Badge, EmptyState, ErrorState, Page, Panel, Skeleton } from "@/components/ui";
import { ALL_BRANCHES } from "@/lib/branches";
import { todayISTKey } from "@/lib/dates";
import { formatCount, formatPercent } from "@/lib/owner/format";
import { addDays } from "@/lib/owner/periods";

const TABS = [["overview", "Overview"], ["sales", "Sales"], ["clinic", "Clinic"], ["surgery", "Surgery"], ["finance", "Finance"], ["people", "People"]].map(([value, label]) => ({ value, label }));
const BOOKS = { LADOLCE: "La Dolce from 1 Dec 2026, Ryan before", RYAN: "Ryan" };
const patient = (r) => <Link href={`/owner/clinic/patients/${r.id}`} className="font-medium text-gray-900 hover:underline">{r.name || "—"}</Link>;
const staff = (r) => <Link href={`/owner/people/staff/${r.id}`} className="font-medium text-gray-900 hover:underline">{r.name}</Link>;
const PATIENTS = [
  { key: "name", label: "Patient", sort: true, render: patient }, { key: "visitDate", label: "Visit date", format: "date", sort: true }, { key: "status", label: "Status", render: (r) => <StatusBadge status={r.status} /> },
  { key: "agent", label: "Agent" }, { key: "counsellor", label: "Counsellor" }, { key: "package", label: "Package", format: "money", sort: true }, { key: "pending", label: "Pending", format: "money", sort: true },
];
const AGENTS = [
  { key: "name", label: "Agent", sort: true, render: staff }, { key: "tl", label: "Team leader" }, { key: "appointments", label: "Appointments", format: "count", sort: true }, { key: "consulted", label: "Came", format: "count", sort: true },
  { key: "converted", label: "Converted", format: "count", sort: true }, { key: "conversionRate", label: "Conversion", format: "percent", sort: true }, { key: "revenue", label: "Money earned", format: "money", sort: true },
];
const COUNSELLORS = [
  { key: "name", label: "Counsellor", sort: true, render: staff }, { key: "counselled", label: "Counselled", format: "count", sort: true }, { key: "counselConverted", label: "Converted", format: "count", sort: true },
  { key: "counselRate", label: "Conversion", format: "percent", sort: true }, { key: "packageValue", label: "Package value", format: "money", sort: true },
];
const STAFF = [{ key: "name", label: "Name", sort: true, render: staff }, { key: "role", label: "Role" }, { key: "tl", label: "Team leader" }, { key: "doj", label: "Joined", format: "date", sort: true }, { key: "phone", label: "Phone" }];
const SURGERIES = [
  { key: "date", label: "Date", format: "date", sort: true }, { key: "name", label: "Patient", sort: true, render: patient }, { key: "technique", label: "Technique" }, { key: "graftsImplanted", label: "Grafts", format: "count", sort: true },
  { key: "doctor", label: "Doctor" }, { key: "location", label: "Location" }, { key: "pending", label: "Pending", format: "money", sort: true },
];
const WAITING = [{ key: "name", label: "Patient", render: patient }, { key: "phone", label: "Phone" }, { key: "received", label: "Paid", format: "money" }, { key: "pending", label: "Pending", format: "money" }, { key: "counsellor", label: "Counsellor" }, { key: "daysSincePayment", label: "Days since payment", format: "count" }];

const SCHEDULED = [{ key: "date", label: "Date", format: "date" }, { key: "name", label: "Patient", render: patient }, { key: "place", label: "Location" }, { key: "ot", label: "OT" }, { key: "technique", label: "Technique" }, { key: "graftsNeeded", label: "Grafts needed", format: "count" }, { key: "doctor", label: "Doctor", render: (r) => r.doctor || "No doctor recorded" }, { key: "pending", label: "Pending", format: "money" }];

const More = ({ href, children }) => <Link href={href} className="text-[13px] font-medium text-indigo-700 hover:underline">{children}</Link>;
const people = (rows) => rows.map((r) => ({ key: r.id, label: r.name, value: r.revenue, href: `/owner/people/staff/${r.id}` }));

function Overview({ d, F }) {
  const t = (metric) => ({ filters: F, metric });
  return (
    <div className="space-y-4">
      <KpiGrid>
        <KpiCard definitionId="revenue" format="money" value={d.revenue} target={t("revenue")} note={d.revenueShare !== null ? `${formatPercent(d.revenueShare)} of all branches` : undefined} />
        <KpiCard definitionId="cashCollected" format="money" value={d.cashCollected} target={t("cashCollected")} />
        <KpiCard definitionId="expensesBooks" format="money" value={d.expenses} goodWhen="down" note="This branch's own lines in the books" />
        <KpiCard definitionId="profit" format="money" value={d.profit} />
        <KpiCard definitionId="appointments" value={d.appointments} target={t("appointments")} note={`${formatCount(d.consulted)} came`} />
        <KpiCard definitionId="converted" value={d.converted} target={t("converted")} note={d.conversionRate !== null ? `${formatPercent(d.conversionRate)} of those who came` : undefined} />
        <KpiCard label="Surgeries done" info="Surgeries with a surgery date in the period (up to now)." value={d.surgeries} target={t("surgeries")} />
        <KpiCard definitionId="pendingDues" format="money" goodWhen="down" value={d.duesPending} note={`${formatCount(d.duesPatients)} patients, now`} />
      </KpiGrid>
      <Panel title="Money earned per day"><TrendChart label="Money earned per day" data={d.trend.map((r) => ({ bucket: r.key, revenue: r.revenue }))} series={[{ key: "revenue", label: "Money earned" }]} /></Panel>
    </div>
  );
}

function Finance({ d, F }) {
  const mix = useOwnerData("/api/owner/sales/by-group", F, { groupBy: "category" });
  const pnl = useOwnerData("/api/owner/finance/pnl", F);
  const part = (s, children) => (s.error ? <ErrorState description={s.error.message} onRetry={s.refresh} /> : s.isLoading ? <Skeleton className="h-40" /> : children(s.data));
  return (
    <div className="space-y-4">
      <KpiGrid>
        <KpiCard label="Income (books)" info="Income in the Close Book P&L for this branch." format="money" value={d.income} />
        <KpiCard definitionId="expensesBooks" format="money" value={d.expenses} goodWhen="down" />
        <KpiCard definitionId="profit" format="money" value={d.profit} />
        <KpiCard label="We owe, now" info="Open payables raised for this branch." format="money" goodWhen="down" value={d.payablesPending} />
      </KpiGrid>
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Where the money came from" actions={<More href={ownerUrl("/owner/finance/revenue", F)}>Revenue</More>}>{part(mix, (m) => <BreakdownBars rows={m.rows.map((r) => ({ key: r.key || "other", label: r.label, value: r.revenue }))} />)}</Panel>
        <Panel title="Expenses by head (books)" actions={<More href={ownerUrl("/owner/finance", F, { tab: "pay" })}>Payables</More>}>{part(pnl, (p) => <BreakdownBars rows={p.heads.map((h) => ({ key: h.key, label: h.label, value: h.amount }))} />)}</Panel>
      </div>
    </div>
  );
}

function Section({ tab, d, F }) {
  if (tab === "overview") return <Overview d={d} F={F} />;
  if (tab === "finance") return <Finance d={d} F={F} />;
  if (tab === "sales") return (
    <div className="space-y-4">
      <Panel title="Who brought the money" description="Payments at this branch, by the patient's agent (top 5)" actions={<More href={ownerUrl("/owner/finance/revenue", F, { groupBy: "agent" })}>All agents</More>}><BreakdownBars rows={people(d.topAgents)} total={d.revenue} /></Panel>
      <OwnerTable id="branch-agents" title="Agents at this branch" description="All their patients in the period, at any branch" path="/api/owner/team/list" filters={F} extra={{ roleGroup: "agents" }} defaultSort={{ key: "revenue", dir: "desc" }} columns={AGENTS} download={{ dataset: "team.employees" }} summary={(x) => `${formatCount(x.total)} agents`} />
    </div>
  );
  if (tab === "clinic") return (
    <div className="space-y-4">
      <OwnerTable id="branch-counsellors" title="Counsellors at this branch" description="All their patients in the period, at any branch" path="/api/owner/team/list" filters={F} extra={{ roleGroup: "counsellors" }} defaultSort={{ key: "counselled", dir: "desc" }} columns={COUNSELLORS} download={{ dataset: "team.employees" }} pageSize={10} />
      <OwnerTable id="branch-patients" title="Appointments" description="Visit date in the period" path="/api/owner/patients/list" filters={F} defaultSort={{ key: "visitDate", dir: "desc" }} columns={PATIENTS} download={{ dataset: "patients" }} summary={(x) => `${formatCount(x.total)} patients`} toolbar={<More href={ownerUrl("/owner/clinic/patients", F)}>Patients page</More>} />
    </div>
  );
  if (tab === "surgery") return (
    <div className="space-y-4">
      <Panel title="Surgeries by technique" actions={<More href={ownerUrl("/owner/surgery", F)}>Surgery page</More>}><BreakdownBars format="count" rows={d.techniques.map((r) => ({ key: r.key, label: r.label, value: r.surgeries }))} /></Panel>
      <OwnerTable id="branch-schedule" title="Surgery schedule" description="Surgeries dated today to 60 days ahead, whatever the period" path="/api/owner/surgery-dept/schedule" filters={{ preset: "custom", from: todayISTKey(), to: addDays(todayISTKey(), 60), branch: F.branch }} columns={SCHEDULED} pageSize={10} emptyTitle="No surgery dated in the next 60 days" toolbar={<More href={ownerUrl("/owner/surgery/schedule", { branch: F.branch })}>OT schedule</More>} />
      <OwnerTable id="branch-surgeries" title="Surgeries done" description="Surgery date in the period, up to now" path="/api/owner/surgery/list" filters={F} defaultSort={{ key: "date", dir: "desc" }} columns={SURGERIES} download={{ dataset: "surgery.list" }} summary={(x) => `${formatCount(x.total)} surgeries`} />
      <OwnerTable id="branch-waiting" title="Waiting for a surgery date" description="As of now, longest since last payment first" path="/api/owner/surgery/upcoming" filters={F} columns={WAITING} download={{ dataset: "surgery.upcoming" }} pageSize={10} summary={(x) => `${formatCount(x.total)} patients`} />
    </div>
  );
  return <OwnerTable id="branch-staff" title="Staff at this branch" description="Active now" path="/api/owner/team/list" filters={F} extra={{ active: "active" }} defaultSort={{ key: "name", dir: "asc" }} columns={STAFF} download={{ dataset: "team.employees" }} summary={(x) => `${formatCount(x.total)} people`} toolbar={<More href={ownerUrl("/owner/people/staff", F)}>Staff page</More>} />;
}

/* Branch 360: the department metrics with this branch, and its open alerts on the side. */
export default function BranchPage({ params }) {
  const branch = decodeURIComponent(use(params).branch);
  const known = ALL_BRANCHES.includes(branch);
  const [filters, setFilters, { ready, params: q }] = useOwnerFilters("thisMonth");
  const F = { ...filters, branch }; // the path's branch, whatever the URL's filter says
  const { data: d, meta, error, isLoading, refreshing, refresh } = useOwnerData(ready && known ? `/api/owner/branches/${encodeURIComponent(branch)}` : null, F);
  useRegisterRecord(known ? { type: "branch", id: branch, label: branch } : null);
  const tab = TABS.some((t) => t.value === q.get("tab")) ? q.get("tab") : "overview";
  const back = <Link href={ownerUrl("/owner/branches", { ...filters, branch: "All" })} className="mb-4 inline-flex items-center gap-1.5 text-[13px] text-gray-500 hover:text-gray-900"><ArrowLeft className="h-4 w-4" aria-hidden />Branches</Link>;
  if (!known) return <Page>{back}<EmptyState title="Branch not found" /></Page>;

  return (
    <Page>
      {back}
      <header className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2"><h1 className="text-xl font-semibold tracking-tight text-gray-900">{branch}</h1>{d && <Badge tone="gray">{d.group === "main" ? "Main branch" : "Collab city"}</Badge>}</div>
          {d && <p className="mt-1 text-sm text-gray-600">Books: {BOOKS[d.books] || d.books} · {formatCount(d.activeStaff)} active staff</p>}
        </div>
        <Updated meta={meta} onRefresh={refresh} busy={refreshing} />
      </header>
      <OwnerFilterBar filters={filters} setFilters={setFilters} branch={false} compare={false} />
      <OwnerTabs label="Section" tabs={TABS} value={tab} onChange={(t) => setFilters({ tab: t === "overview" ? "" : t })} className="mb-4" />
      {error ? <ErrorState description={error.message} onRetry={refresh} /> : !d || isLoading ? <Skeleton className="h-96" /> : (
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_18rem]">
          <div className="min-w-0"><Section tab={tab} d={d} F={F} /></div>
          <aside>
            <Panel title="Open alerts" flush>
              {!d.alerts.length ? <p className="px-4 py-5 text-sm text-gray-500">None for this branch.</p> : (
                <ul className="divide-y divide-gray-100">
                  {d.alerts.map((a) => (
                    <li key={a.id}>
                      <Link href={`/owner/alerts?id=${a.id}`} className="flex gap-2.5 px-4 py-2 text-[13px] hover:bg-gray-50">
                        <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${SEVERITY[a.severity].dot}`} role="img" aria-label={SEVERITY[a.severity].label} />
                        <span className="min-w-0 text-gray-800">{a.title}{a.amount ? <span className="block text-xs text-gray-500 tabular-nums">{figure({ amount: a.amount })}</span> : null}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
          </aside>
        </div>
      )}
    </Page>
  );
}
