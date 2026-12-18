"use client";

import Link from "next/link";
import { use } from "react";
import { useSession } from "next-auth/react";
import { ArrowLeft, Phone } from "lucide-react";
import KpiCard, { KpiGrid } from "@/components/owner/KpiCard";
import OwnerFilterBar from "@/components/owner/OwnerFilterBar";
import OwnerTable from "@/components/owner/OwnerTable";
import OwnerTabs from "@/components/owner/OwnerTabs";
import StatusBadge from "@/components/owner/StatusBadge";
import TrendChart from "@/components/owner/TrendChart";
import Updated from "@/components/owner/Updated";
import useOwnerData from "@/components/owner/useOwnerData";
import useOwnerFilters from "@/components/owner/useOwnerFilters";
import { useRegisterRecord } from "@/components/owner/OwnerNav";
import RecordAlerts from "@/components/owner/alerts/RecordAlerts";
import { AgentRail, AgentTab, AgentTargets } from "@/components/owner/sales/AgentTabs";
import MemberTab, { MemberTiles } from "@/components/owner/surgery/MemberTabs";
import CounsellorTab, { CounsellorTiles } from "@/components/owner/clinic/CounsellorTabs";
import { Badge, EmptyState, ErrorState, Page, Panel, Skeleton, table } from "@/components/ui";
import { ROLE_GROUPS } from "@/lib/owner/definitions";
import { formatCount, formatDate, formatMoney, formatPercent, formatTenure } from "@/lib/owner/format";
import { autoGroup } from "@/lib/owner/periods";

const DOC_TONE = { VERIFIED: "green", UPLOADED: "blue", PENDING: "amber", REJECTED: "red" };
const ONBOARDING = { DOCS_PENDING: "Documents pending", DOCS_SUBMITTED: "Documents submitted", EMPLOYEE_CREATED: "Employee created", OFFER_ISSUED: "Offer issued", CANCELLED: "Cancelled" };
const OFFER_TONE = { ISSUED: "green", SUPERSEDED: "gray", REVOKED: "red" };

// HR onboarding documents of one person (read-only).
function DocumentsTab({ hr, complete }) {
  const o = hr.onboarding;
  if (!o) return <Panel><EmptyState title={complete ? "Documents marked complete" : "No HR onboarding for this person"} description="Documents are collected through HR onboarding; staff added before it have none here." className="py-6" /></Panel>;
  return (
    <Panel flush title="HR documents" description={`${ONBOARDING[o.status] || o.status} · ${o.progress.done} of ${o.progress.required} required documents in${o.progress.rejected ? ` · ${o.progress.rejected} rejected` : ""}`}>
      <Simple head={[["Document"], ["Required"], ["Status"], ["Files"], ["Checked by"]]} rows={o.documents.map((x) => [x.label, x.required ? "Yes" : "No", <Badge key="s" tone={DOC_TONE[x.status]}>{x.status.charAt(0) + x.status.slice(1).toLowerCase()}{x.rejectReason ? `: ${x.rejectReason}` : ""}</Badge>,
        x.files.length ? x.files.map((f, i) => <a key={i} href={f.url} target="_blank" rel="noreferrer" className="mr-2 text-blue-700 hover:underline">{f.name}</a>) : "—", x.verifiedBy ? `${x.verifiedBy}${x.verifiedAt ? `, ${formatDate(x.verifiedAt)}` : ""}` : "—"])} empty="No documents on the checklist" />
    </Panel>
  );
}

function OfferTab({ offers }) {
  return (
    <Panel flush title="Offer letters" description="Newest first">
      <Simple head={[["Issued"], ["Version"], ["Status"], ["Designation"], ["Monthly salary", 1], ["Issued by"], ["Emailed"], ["Letter"]]} rows={offers.map((o) => [formatDate(o.issuedAt), `v${o.version}`, <Badge key="s" tone={OFFER_TONE[o.status]}>{o.status.charAt(0) + o.status.slice(1).toLowerCase()}</Badge>, o.designation || "—", o.monthlySalary ? formatMoney(o.monthlySalary) : "—", `${o.by || "—"}${o.override ? " (issued without complete documents)" : ""}`, o.mailed ? (o.mailed === true ? "Yes" : formatDate(o.mailed)) : "No", o.url ? <a key="l" href={o.url} target="_blank" rel="noreferrer" className="text-blue-700 hover:underline">Open PDF</a> : "—"])} empty="No offer letter issued" />
    </Panel>
  );
}

const GROUP_LABEL = Object.fromEntries(ROLE_GROUPS.map((g) => [g.id, g.label]));
const PURPOSE = { SALARY: "Salary", INCENTIVE: "Incentive" };
const monthName = (m, y) => new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString("en-IN", { month: "short", year: "numeric", timeZone: "UTC" });
const patientLink = (r) => <Link href={`/owner/clinic/patients/${r.id || r.patientId}`} className="font-medium text-gray-900 hover:underline">{r.name || r.patient || "—"}</Link>;
const PATIENT_COLUMNS = [
  { key: "name", label: "Patient", sort: true, render: patientLink },
  { key: "branch", label: "Branch" },
  { key: "visitDate", label: "Visit date", format: "date", sort: true },
  { key: "status", label: "Status", render: (r) => <StatusBadge status={r.status} /> },
  { key: "package", label: "Package", format: "money", sort: true },
  { key: "pending", label: "Pending", format: "money", sort: true },
];

function Simple({ head, rows, empty = "Nothing in this period" }) {
  if (!rows.length) return <EmptyState title={empty} className="py-8" />;
  return (
    <div className={table.wrap}>
      <table className={table.table}>
        <thead className={table.thead}><tr>{head.map(([h, num]) => <th key={h} scope="col" className={num ? table.thNum : table.th}>{h}</th>)}</tr></thead>
        <tbody className={table.tbody}>{rows.map((cells, i) => <tr key={i} className={table.tr}>{cells.map((c, j) => <td key={j} className={head[j][1] ? table.tdNum : table.td}>{c}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}

function SalesTab({ id, filters, s }) {
  const group = autoGroup(filters);
  const trend = useOwnerData("/api/owner/sales/by-group", filters, { groupBy: group, agentId: id });
  return (
    <div className="space-y-4">
      <KpiGrid>
        <KpiCard definitionId="appointments" value={s.appointments} />
        <KpiCard definitionId="consulted" value={s.consulted} />
        <KpiCard definitionId="converted" value={s.converted} note={s.conversionRate !== null ? `${formatPercent(s.conversionRate)} of those who came` : undefined} />
        <KpiCard definitionId="byAgent" label="Money earned" format="money" value={s.revenue} />
      </KpiGrid>
      <Panel title={`Money earned from their patients, per ${group}`}>
        {trend.error ? <ErrorState description={trend.error.message} onRetry={trend.refresh} /> : trend.isLoading ? <Skeleton className="h-56" /> : <TrendChart data={trend.data.rows.map((r) => ({ bucket: r.key, revenue: r.revenue }))} series={[{ key: "revenue", label: "Money earned" }]} group={group} height={220} />}
      </Panel>
      <OwnerTable id="emp-agent" title="Patients they brought in" description="Visit date in the period" path="/api/owner/patients/list" filters={filters} extra={{ agentId: id }} defaultSort={{ key: "visitDate", dir: "desc" }} columns={PATIENT_COLUMNS} download={{ dataset: "patients", extra: { agentId: id } }} summary={(d) => `${formatCount(d.total)} patients`} />
    </div>
  );
}

function CounsellingTab({ id, filters, s }) {
  return (
    <div className="space-y-4">
      <KpiGrid>
        <KpiCard label="Counselled" value={s.counselled} />
        <KpiCard label="Converted" value={s.counselConverted} note={s.counselRate !== null ? `${formatPercent(s.counselRate)}` : undefined} />
        <KpiCard label="Package value sold" info="Final package of the patients they counselled who converted." format="money" value={s.packageValue} />
        <KpiCard label="Average package" format="money" value={s.avgPackage} />
      </KpiGrid>
      <OwnerTable id="emp-couns" title="Patients they counselled" description="Visit date in the period" path="/api/owner/patients/list" filters={filters} extra={{ counsellorId: id }} defaultSort={{ key: "visitDate", dir: "desc" }} columns={PATIENT_COLUMNS} download={{ dataset: "patients", extra: { counsellorId: id } }} summary={(d) => `${formatCount(d.total)} patients`} />
    </div>
  );
}

function IncentivesTab({ id, filters }) {
  const { data, error, isLoading, refresh } = useOwnerData("/api/owner/team/incentives", filters, { employeeId: id });
  if (error) return <Panel><ErrorState description={error.message} onRetry={refresh} /></Panel>;
  if (isLoading) return <Skeleton className="h-40" />;
  return (
    <Panel flush title="Incentives on patients" description={`${formatMoney(data.total)} in the period`}>
      <Simple head={[["Date"], ["Patient"], ["Purpose"], ["Amount", 1], ["Payable"]]} rows={data.rows.map((r) => [formatDate(r.date), patientLink(r), r.purpose, formatMoney(r.amount), r.payableStatus])} />
    </Panel>
  );
}

// The department a staff page is opened from: its first tab and its way back.
const LENSES = {
  overview: { href: "/owner/people/staff", label: "Staff directory" },
  sales: { href: "/owner/sales/agents", label: "Agents" },
  counselling: { href: "/owner/clinic/counsellors", label: "Counsellors" },
  surgeries: { href: "/owner/surgery/team", label: "Surgical team" },
};

// Lenses with their own tabs, and the route that fills them.
const DESKS = {
  sales: { path: "/api/owner/sales-dept/agents", tabs: [["overview", "Overview"], ["patients", "Patients"], ["funnel", "Funnel"], ["trend", "Trend"], ["earnings", "Earnings"]] },
  counselling: { path: "/api/owner/clinic/counsellors", tabs: [["overview", "Overview"], ["consultations", "Consultations"], ["conversion", "Conversion"], ["packages", "Packages"], ["trend", "Trend"]] },
  surgeries: { path: "/api/owner/surgery-dept/team", tabs: [["overview", "Overview"], ["surgeries", "Surgeries"], ["workload", "Workload"], ["coworkers", "Co-workers"], ["pay", "Pay"]] },
};

/* One staff member's file, the same data under every department route; lens picks the first tab. */
export default function StaffProfile({ params, lens = "overview" }) {
  const { id } = use(params);
  const way = LENSES[lens] || LENSES.overview;
  const { data: session } = useSession();
  const [filters, setFilters, { ready, params: q }] = useOwnerFilters(DESKS[lens] ? "thisMonth" : "today");
  const { data: d, meta, error, isLoading, refreshing, refresh } = useOwnerData(ready ? `/api/owner/team/${id}` : null, filters);
  const desk = DESKS[lens];
  const agent = useOwnerData(ready && desk ? `${desk.path}/${id}` : null, { ...filters, branch: "All" }); // the person's whole work, as in the file
  useRegisterRecord(d?.profile && { type: "employee", id: d.profile.id, label: d.profile.employeeId ? `${d.profile.name} (${d.profile.employeeId})` : d.profile.name });
  const back = <Link href={way.href} className="mb-4 inline-flex items-center gap-1.5 text-[13px] text-gray-500 hover:text-gray-900"><ArrowLeft className="h-4 w-4" aria-hidden />{way.label}</Link>;

  if (error) return <Page>{back}{error.status === 404 ? <EmptyState title="Staff member not found" /> : <ErrorState description={error.message} onRetry={refresh} />}</Page>;
  if (!d || isLoading) return <Page>{back}<Skeleton className="mb-4 h-24" /><Skeleton className="h-96" /></Page>;
  const p = d.profile, s = d.stats;
  const tabs = desk ? desk.tabs.map(([value, label]) => ({ value, label })) : [
    { value: "overview", label: "Overview" },
    d.has.sales && { value: "sales", label: "Sales" },
    d.has.counselling && { value: "counselling", label: "Counselling" },
    d.has.surgeries && { value: "surgeries", label: "Surgeries" },
    d.has.pay && { value: "pay", label: "Pay" },
    { value: "incentives", label: "Incentives" },
    { value: "documents", label: "Documents" },
    { value: "offer", label: "Offer letter" },
  ].filter(Boolean);
  const salesTab = lens === "sales" ? "patients" : "sales";
  const tabHref = (t) => { const n = new URLSearchParams(q); n.set("tab", t); return `?${n}`; };
  const first = !desk && tabs.some((t) => t.value === lens) ? lens : "overview";
  const tab = tabs.some((t) => t.value === q.get("tab")) ? q.get("tab") : first;
  const facts = [
    ["Employee ID", p.employeeId], ["Role", `${p.role}${p.role ? ` (${GROUP_LABEL[p.roleGroup]})` : ""}`], ["Branch", p.branch], ["Email", p.email],
    ["Joined", p.doj && `${formatDate(p.doj)} · ${formatTenure(p.doj)}`], ["Team leader", p.tl], ["Manager", p.manager], ["Reports to", p.reportingTo],
    ["Base salary", p.baseSalary ? `${formatMoney(p.baseSalary)}${p.salaryType ? ` · ${p.salaryType.toLowerCase()}` : ""}` : ""],
    ["Documents", p.documentsComplete ? "Complete" : "Not complete"], ["Offer letter", p.offerLetterIssuedAt ? `Issued ${formatDate(p.offerLetterIssuedAt)}` : "Not issued"],
  ].filter(([, v]) => v);

  return (
    <Page>
      {back}
      <header className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-semibold tracking-tight text-gray-900">{p.name}</h1>
            {!p.active && <Badge tone="gray">Left</Badge>}
          </div>
          <p className="mt-1 flex flex-wrap items-center gap-x-3 text-sm text-gray-600">
            {p.phone && <a href={`tel:${p.phone}`} className="inline-flex items-center gap-1 text-indigo-700 hover:underline"><Phone className="h-3.5 w-3.5" aria-hidden />{p.phone}</a>}
            <span>{p.role || "No role"}</span><span>{p.branch}</span>
          </p>
        </div>
        <Updated meta={meta} onRefresh={refresh} busy={refreshing} />
      </header>
      <RecordAlerts id={p.id} />
      <OwnerFilterBar filters={filters} setFilters={setFilters} compare={false} branch={!desk} />
      {lens === "sales" && <AgentRail agent={agent} />}
      <OwnerTabs label="Section" tabs={tabs} value={tab} onChange={(t) => setFilters({ tab: t === first ? "" : t })} className="mb-4" />

      {tab === "overview" && (
        <div className="space-y-4">
          <Panel title="Profile" actions={session?.user?.role === "super-admin" && <Link href={`/hr-admin/employees/${p.id}`} className="text-[13px] font-medium text-indigo-700 hover:underline">HR record</Link>}>
            <dl className="grid grid-cols-1 gap-x-6 gap-y-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
              {facts.map(([l, v]) => <div key={l}><dt className="text-xs text-gray-500">{l}</dt><dd className="mt-0.5 text-gray-900">{v}</dd></div>)}
            </dl>
          </Panel>
          {lens === "counselling" && <CounsellorTiles agent={agent} />}
          {lens === "surgeries" && <MemberTiles agent={agent} />}
          {!["counselling", "surgeries"].includes(lens) && <KpiGrid>
            {(d.has.sales || s.appointments > 0) && <KpiCard label="Patients brought in" value={s.appointments} href={tabHref(salesTab)} note={`${formatCount(s.converted)} converted`} />}
            {(d.has.sales || s.revenue > 0) && <KpiCard label="Money earned" info="Paid in the period by patients they brought in." format="money" value={s.revenue} href={tabHref(salesTab)} />}
            {d.has.counselling && lens !== "sales" && <KpiCard label="Counselled" value={s.counselled} href={tabHref("counselling")} note={`${formatCount(s.counselConverted)} converted`} />}
            {d.has.surgeries && lens !== "sales" && <KpiCard label="Surgeries" value={s.surgeries} href={tabHref("surgeries")} />}
          </KpiGrid>}
          {desk && lens !== "surgeries" && <AgentTargets agent={agent} />}
        </div>
      )}
      {lens === "sales" && ["patients", "funnel", "trend"].includes(tab) && <AgentTab tab={tab} id={p.id} agent={agent} filters={filters} />}
      {lens === "counselling" && tab !== "overview" && <CounsellorTab tab={tab} id={p.id} agent={agent} filters={filters} />}
      {["workload", "coworkers"].includes(tab) && <MemberTab tab={tab} agent={agent} />}
      {tab === "sales" && <SalesTab id={p.id} filters={filters} s={s} />}
      {tab === "counselling" && <CounsellingTab id={p.id} filters={filters} s={s} />}
      {tab === "surgeries" && (
        <Panel flush title="Surgeries" description="Surgery date in the period">
          <Simple head={[["Date"], ["Patient"], ["Branch"], ["As"], ["Technique"], ["Grafts", 1]]} rows={d.surgeries.map((r) => [formatDate(r.date), patientLink(r), r.branch, r.slots, r.technique || "—", r.grafts ? formatCount(r.grafts) : "—"])} />
        </Panel>
      )}
      {(tab === "pay" || tab === "earnings") && (
        <div className="space-y-4">
          <Panel flush title="Salary and incentives" description="Last 12 months, in the active books">
            <Simple head={[["Month"], ["Type"], ["Raised", 1], ["Paid", 1], ["Pending", 1], ["Status"]]} rows={d.pay.map((r) => [monthName(r.month, r.year), PURPOSE[r.purpose], formatMoney(r.raised), formatMoney(r.paid), r.pending ? formatMoney(r.pending) : "—", r.status])} empty="Nothing raised" />
          </Panel>
          <Panel flush title="Payments made to them">
            <Simple head={[["Date"], ["For"], ["Amount", 1], ["Method"], ["Account"]]} rows={d.payments.map((r) => [formatDate(r.date), PURPOSE[r.purpose] || r.purpose, formatMoney(r.amount), r.method, r.account])} empty="No payments" />
          </Panel>
        </div>
      )}
      {tab === "earnings" && <div className="mt-4"><IncentivesTab id={p.id} filters={filters} /></div>}
      {tab === "incentives" && <IncentivesTab id={p.id} filters={filters} />}
      {tab === "documents" && <DocumentsTab hr={d.hr} complete={p.documentsComplete} />}
      {tab === "offer" && <OfferTab offers={d.hr.offers} />}
    </Page>
  );
}
