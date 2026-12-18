"use client";

import Link from "next/link";
import { useEffect } from "react";
import { preload } from "swr";
import { ChevronRight } from "lucide-react";
import { SEVERITY, figure } from "@/components/owner/alerts/alertUi";
import KpiCard, { KpiGrid } from "@/components/owner/KpiCard";
import OwnerPage from "@/components/owner/OwnerPage";
import TrendChart from "@/components/owner/TrendChart";
import Updated from "@/components/owner/Updated";
import useOwnerData, { ownerUrl } from "@/components/owner/useOwnerData";
import { Badge, ErrorState, Panel, Skeleton, table } from "@/components/ui";
import { ENTITIES } from "@/lib/entities";
import { SINGLE_DAY_NOTE } from "@/lib/owner/definitions";
import { formatCount, formatMoney, formatPercent } from "@/lib/owner/format";
import useCrmData, { jsonFetcher } from "@/lib/useCrmData";

const greeting = () => {
  const h = Number(new Date().toLocaleString("en-GB", { timeZone: "Asia/Kolkata", hour: "numeric", hour12: false }));
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
};
const todayText = () => new Date().toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", weekday: "short", day: "numeric", month: "short" });
const PERIOD_WORD = { today: "Today", yesterday: "Yesterday", last7: "Last 7 days", thisMonth: "This month", lastMonth: "Last month", thisYear: "This year" };
const plural = (n, one, many = `${one}s`) => `${formatCount(n)} ${n === 1 ? one : many}`;
const rupees = (n) => formatMoney(Math.round(n || 0));
const signed = (n) => (n >= 0 ? `+${rupees(n)}` : `−${rupees(-n)}`);
const monthShort = (p) => new Date(Date.UTC(p.year, p.month - 1, 1)).toLocaleDateString("en-IN", { month: "short", timeZone: "UTC" });

// One sentence from the numbers (a template, no AI).
function summary(o, filters) {
  const s = o.sales?.data, p = o.patients?.data, g = o.surgery?.data, f = o.finance?.data;
  const parts = [
    s && `${rupees(s.revenue)} earned from ${plural(s.payments, "payment")}`,
    f && `profit (books) ${rupees(f.profit)}`,
    p && `${plural(p.appointments, "appointment")}, ${formatCount(p.consulted)} came, ${formatCount(p.converted)} converted`,
    g && plural(g.surgeries, "surgery", "surgeries"),
  ].filter(Boolean);
  return parts.length ? `${PERIOD_WORD[filters.preset] || `${filters.from} to ${filters.to}`}: ${parts.join(" · ")}.` : "";
}

// A block of the page: its data, or its own error with a retry.
function Block({ block, refresh, loading, className = "h-28", children }) {
  if (loading) return <Skeleton className={className} />;
  if (block?.error) return <ErrorState description={block.error} onRetry={refresh} />;
  return block?.data ? children(block.data) : null;
}

// lines: [label, value]; a value whose source failed shows "—".
function Department({ title, href, alerts, lines }) {
  return (
    <Link href={href} className="group rounded-lg border border-gray-200 bg-white px-4 py-3 transition-colors hover:border-gray-300 hover:bg-gray-50/50">
      <div className="mb-2 flex items-center gap-2 text-[13px] font-medium text-gray-900">
        {title}
        {alerts > 0 && <span className="rounded-full bg-amber-100 px-1.5 text-[11px] font-semibold leading-5 text-amber-800 tabular-nums" aria-label={`${alerts} alerts`}>{alerts}</span>}
        <span className="ml-auto inline-flex items-center text-xs font-normal text-gray-500 group-hover:text-gray-900">Open<ChevronRight className="h-3.5 w-3.5" aria-hidden /></span>
      </div>
      <dl className="space-y-1 text-[13px]">
        {lines.map(([label, value]) => <div key={label} className="flex justify-between gap-2"><dt className="text-gray-600">{label}</dt><dd className="min-w-0 truncate font-medium tabular-nums text-gray-900">{value ?? "—"}</dd></div>)}
      </dl>
    </Link>
  );
}

function Home({ filters }) {
  // Two calls (Fixes 02, 5.7): the figures at the top first (lib/owner/overview.js CRITICAL_BLOCKS), the rest after.
  const top = useOwnerData("/api/owner/overview", filters, { part: "critical" });
  const rest = useOwnerData("/api/owner/overview", filters, { part: "secondary" });
  const { meta, isLoading, refreshing } = top, error = top.error || rest.error;
  const o = top.data ? { ...rest.data, ...top.data } : undefined;
  const restLoading = rest.isLoading;
  const refresh = () => Promise.all([top.refresh(), rest.refresh()]);
  const { data: alertsJson } = useCrmData("/api/owner/alerts/summary"); // the shell's request, shared
  const go = (path) => ownerUrl(path, filters);
  // Once Home is in, fetch the slowest page's first view (Finance, this month) so opening it is instant.
  const loaded = !!o;
  useEffect(() => {
    if (loaded) for (const part of ["critical", "secondary"]) preload(ownerUrl("/api/owner/finance/overview", { preset: "thisMonth" }, { part }), jsonFetcher);
  }, [loaded]);
  const D = (name) => o?.[name]?.data;
  const sales = D("sales"), fin = D("finance"), pat = D("patients"), surg = D("surgery"), agents = D("agents"), mkt = D("marketing"), collab = D("collab"), team = D("team"), pay = D("payroll"), inv = D("inventory"), targets = D("targets"), ot = D("surgeryToday"), calls = D("followUps");
  const single = filters.from === filters.to;
  const books = meta?.entity && meta.entity !== "ALL" ? `${ENTITIES[meta.entity]?.label} books` : "Combined books";
  const before = (d, key) => (filters.compare ? d?.previous?.[key] : undefined);
  const spark = (name, key) => (D(name)?.rows || D(name))?.map((r) => r[key]);
  const target = (metric) => (filters.preset === "thisMonth" ? { row: targets?.rows.find((r) => r.metric === metric) } : undefined);
  const alertsIn = (id) => { const d = alertsJson?.data?.byDepartment?.[id]; return d ? d.critical + d.warning : 0; };
  const B = (name, children, className) => <Block block={o?.[name]} refresh={refresh} loading={!o?.[name] && (isLoading || restLoading)} className={className}>{children}</Block>;
  // What a day must bring for the month's target, when the trend shows one month.
  const revenueTarget = targets?.rows.find((r) => r.metric === "revenue");
  const perDay = revenueTarget && (single || filters.preset === "thisMonth" || filters.preset === "lastMonth") ? Math.round(revenueTarget.target / targets.days) : null;

  return (
    <>
      <section className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-base font-semibold text-gray-900">{greeting()} <span className="font-normal text-gray-500">· {todayText()}</span> {meta && <Badge tone="indigo" className="ml-1 align-middle">{books}</Badge>}</p>
          {o ? <p className="mt-1 text-sm text-gray-700">{summary(o, filters)}</p> : isLoading && <Skeleton className="mt-2 h-4 w-96 max-w-full" />}
        </div>
        <Updated meta={meta} onRefresh={refresh} busy={refreshing} />
      </section>
      {error && <ErrorState className="mb-4" description={error.message} onRetry={refresh} />}

      <h2 className="sr-only">Business</h2>
      <KpiGrid className="mb-5 lg:grid-cols-3">
        <KpiCard definitionId="revenue" format="money" value={sales?.revenue} previous={before(sales, "revenue")} loading={isLoading} target={target("revenue")} spark={spark("trend", "revenue")} href={go("/owner/finance/revenue")} note={o?.sales.error} />
        <KpiCard definitionId="cashCollected" format="money" value={sales?.cashCollected} previous={before(sales, "cashCollected")} loading={isLoading} target={target("cashCollected")} spark={spark("trend", "cashCollected")} href={go("/owner/finance/revenue")}
          note={sales?.throughFinance ? `+ ${rupees(sales.throughFinance)} through Bajaj/Fibe` : undefined} />
        <KpiCard definitionId="profit" format="money" value={fin?.profit} previous={before(fin, "profit")} loading={isLoading} href={go("/owner/finance")}
          note={fin ? [`Income ${rupees(fin.income)} − expenses ${rupees(fin.expenses)}`, ...(single ? [SINGLE_DAY_NOTE] : [])] : o?.finance.error} />
        <KpiCard definitionId="appointments" value={pat?.appointments} previous={before(pat, "appointments")} loading={isLoading} target={target("appointments")} spark={spark("patientDays", "appointments")} href={go("/owner/clinic/patients")} note={pat ? `${formatCount(pat.consulted)} came` : o?.patients.error} />
        <KpiCard definitionId="converted" value={pat?.converted} previous={before(pat, "converted")} loading={isLoading} target={target("converted")} spark={spark("patientDays", "converted")} href={go("/owner/clinic/patients")} note={pat ? `${formatPercent(pat.convertedRate)} of those who came` : undefined} />
        <KpiCard label="Surgeries done" info="Surgeries with a surgery date in the period (up to now)." value={surg?.surgeries} previous={before(surg, "surgeries")} loading={isLoading} target={target("surgeries")} spark={spark("surgeryDays", "surgeries")} href={go("/owner/surgery")} note={o?.surgery.error} />
      </KpiGrid>

      <h2 className="mb-2 text-sm font-semibold text-gray-900">Departments</h2>
      {isLoading || restLoading ? <Skeleton className="mb-5 h-64" /> : o && (
        <div className="mb-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Department title="Sales" href={go("/owner/sales")} alerts={alertsIn("sales")} lines={[["Patients brought by agents", agents && formatCount(agents.brought)], ["Conversion", agents && formatPercent(agents.conversionRate)], ["Top team leader", agents && (agents.topTl?.name || "None yet")]]} />
          <Department title="Clinic" href={go("/owner/clinic")} alerts={alertsIn("clinic")} lines={[["Appointments", pat && formatCount(pat.appointments)], ["Came", pat && formatCount(pat.consulted)], ["Follow-ups due", calls && formatCount(calls.count)]]} />
          <Department title="Surgery" href={go("/owner/surgery")} alerts={alertsIn("surgery")} lines={[["In OT today", ot && formatCount(ot.count)], ["Waiting for a date", surg && formatCount(surg.waiting)]]} />
          <Department title="Marketing" href={go("/owner/marketing")} alerts={alertsIn("marketing")} lines={[["Ad spend", mkt && rupees(mkt.spend)], ["Leads", mkt && formatCount(mkt.leads)], ["Earned per ₹1 spent", mkt && (mkt.roas === null ? "—" : `₹${mkt.roas}`)]]} />
          <Department title="Finance" href={go("/owner/finance")} alerts={alertsIn("finance")} lines={[["Cash & bank now", fin && rupees(fin.cashBank)], ["We owe", fin && rupees(fin.payablesPending)], ["Owed to us", fin && rupees(fin.receivablesPending)]]} />
          {collab && <Department title="Collab" href={go("/owner/collab")} alerts={alertsIn("collab")} lines={[["Money earned", rupees(collab.revenue)], ["Balance with clinics", signed(collab.net)], ["Open cases", formatCount(collab.openCases)]]} />}
          <Department title="HR & People" href={go("/owner/people")} alerts={alertsIn("people")} lines={[["Active staff", team && formatCount(team.active)], ["Joined this month", team && formatCount(team.joinedThisMonth)], [pay ? `${monthShort(pay)} salary still to pay` : "Salary still to pay", pay && rupees(pay.pending)]]} />
          <Department title="Inventory" href="/owner/inventory" alerts={alertsIn("inventory")} lines={[["Expired", inv && formatCount(inv.expired)], ["Expiring in 30 days", inv && formatCount(inv.expiring30)]]} />
        </div>
      )}

      <div className="mb-5 grid gap-4 xl:grid-cols-3">
        <Panel title="Money earned per day" description={single ? `${filters.preset === "today" ? "Today" : "The chosen day"} in dark blue, in its month` : "In the period"} className="xl:col-span-2">
          {B("trend", (t) => (
            <TrendChart label="Money earned per day" data={t.rows.map((r) => ({ bucket: r.key, revenue: single && r.key === filters.to ? 0 : r.revenue, day: single && r.key === filters.to ? r.revenue : 0, ...(perDay && { perDay }) }))}
              series={[
                { key: "revenue", label: "Money earned", stack: "a", color: single ? "#93c5fd" : undefined },
                ...(single ? [{ key: "day", label: filters.preset === "today" ? "Today" : "Chosen day", stack: "a", color: "#2563eb" }] : []),
                ...(perDay ? [{ key: "perDay", label: "Needed per day for the target", type: "line", dashed: true }] : []),
              ]} />
          ), "h-64")}
        </Panel>
        <Panel title="Needs attention" flush actions={<Link href="/owner/alerts" className="text-[13px] font-medium text-indigo-700 hover:underline">All alerts</Link>}>
          {B("alerts", (a) => !a.rows.length ? <p className="px-4 py-6 text-center text-sm text-gray-500">Nothing needs attention.</p> : (
            <ul className="divide-y divide-gray-100">
              {a.rows.map((r) => (
                <li key={r.id}>
                  <Link href={`/owner/alerts?id=${r.id}`} className="flex gap-2.5 px-4 py-2 text-[13px] hover:bg-gray-50">
                    <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${SEVERITY[r.severity].dot}`} role="img" aria-label={SEVERITY[r.severity].label} />
                    <span className="min-w-0 flex-1 text-gray-800">{r.title}{r.amount ? <span className="block text-xs text-gray-500 tabular-nums">{figure({ amount: r.amount })}</span> : null}</span>
                  </Link>
                </li>
              ))}
            </ul>
          ), "h-64 m-4")}
        </Panel>
      </div>

      <Panel title="Branches" flush actions={<Link href={ownerUrl("/owner/branches", { ...filters, branch: "All" })} className="text-[13px] font-medium text-indigo-700 hover:underline">Compare all</Link>}>
        {B("branches", (b) => (
          <div className={table.wrap}>
            <table className={table.table}>
              <thead className={table.thead}><tr><th scope="col" className={table.th}>Branch</th>{["Money earned", "Appointments", "Converted", "Surgeries", "Money target"].map((h) => <th key={h} scope="col" className={table.thNum}>{h}</th>)}</tr></thead>
              <tbody className={table.tbody}>
                {b.rows.map((r) => (
                  <tr key={r.key} className={table.tr}>
                    <td className={table.td}><Link href={ownerUrl(r.key === "COLLAB" ? "/owner/branches" : `/owner/branches/${encodeURIComponent(r.key)}`, { ...filters, branch: "All" }, r.key === "COLLAB" ? { group: "collab" } : {})} className="font-medium text-gray-900 hover:underline">{r.label}</Link></td>
                    <td className={table.tdNum}>{rupees(r.revenue)}</td>
                    <td className={table.tdNum}>{formatCount(r.appointments)}</td>
                    <td className={table.tdNum}>{formatCount(r.converted)}</td>
                    <td className={table.tdNum}>{formatCount(r.surgeries)}</td>
                    <td className={table.tdNum}>{r.target ? formatPercent(r.target.achievement) : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ), "h-48 m-4")}
      </Panel>
    </>
  );
}

export default function OwnerDashboard() {
  return (
    <OwnerPage title="Home" description="How the business is doing." defaultPreset="today">
      {({ filters }) => <Home filters={filters} />}
    </OwnerPage>
  );
}
