"use client";

import Link from "next/link";
import { AlertTriangle, ChevronRight, Sparkles } from "lucide-react";
import KpiCard, { KpiGrid } from "@/components/owner/KpiCard";
import OwnerPage from "@/components/owner/OwnerPage";
import TrendChart from "@/components/owner/TrendChart";
import Updated from "@/components/owner/Updated";
import useOwnerData, { ownerUrl } from "@/components/owner/useOwnerData";
import { Badge, ErrorState, Panel, Skeleton, buttonClass } from "@/components/ui";
import { ENTITIES } from "@/lib/entities";
import { SINGLE_DAY_NOTE } from "@/lib/owner/definitions";
import { formatCount, formatMoney } from "@/lib/owner/format";

const greeting = () => {
  const h = Number(new Date().toLocaleString("en-GB", { timeZone: "Asia/Kolkata", hour: "numeric", hour12: false }));
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
};
const todayText = () => new Date().toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", weekday: "long", day: "numeric", month: "long", year: "numeric" });
const PERIOD_WORD = { today: "Today", yesterday: "Yesterday", last7: "Last 7 days", thisMonth: "This month", lastMonth: "Last month", thisYear: "This year" };
const plural = (n, one, many = `${one}s`) => `${formatCount(n)} ${n === 1 ? one : many}`;

// One sentence from the numbers (a template, no AI).
function summary(o, filters) {
  const s = o.sales?.data, p = o.patients?.data, g = o.surgery?.data, f = o.finance?.data;
  const parts = [
    s && `${formatMoney(Math.round(s.revenue))} earned from ${plural(s.payments, "payment")}`,
    f && `profit (books) ${formatMoney(Math.round(f.profit))}`,
    p && `${plural(p.appointments, "appointment")}, ${formatCount(p.consulted)} came, ${formatCount(p.converted)} converted`,
    g && plural(g.surgeries, "surgery", "surgeries"),
  ].filter(Boolean);
  return parts.length ? `${PERIOD_WORD[filters.preset] || `${filters.from} to ${filters.to}`}: ${parts.join(" · ")}.` : "";
}

// A block of the overview: its data, or its own error with a retry.
function Block({ block, refresh, loading, className = "h-28", children }) {
  if (loading) return <Skeleton className={className} />;
  if (block?.error) return <ErrorState description={block.error} onRetry={refresh} />;
  return block?.data ? children(block.data) : null;
}

function Leaders({ title, rows }) {
  return (
    <div>
      <h3 className="mb-2 text-xs font-medium uppercase tracking-wide text-gray-500">{title}</h3>
      {!rows.length ? <p className="text-sm text-gray-500">No sales in this period</p> : (
        <ol className="space-y-1.5">
          {rows.map((r, i) => (
            <li key={`${r.employeeId ?? r.key}-${i}`} className="flex items-baseline justify-between gap-3 text-[13px]">
              <Link href={`/owner/people/staff/${r.employeeId}`} className="min-w-0 truncate hover:underline"><span className="mr-1.5 text-gray-400">{i + 1}.</span>{r.name}</Link>
              <span className="shrink-0 tabular-nums text-gray-900">{formatMoney(Math.round(r.revenue))}</span>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

function Tile({ title, href, lines }) {
  return (
    <Link href={href} className="group rounded-xl border border-gray-200 bg-white px-4 py-3.5 transition-colors hover:border-gray-300 hover:bg-gray-50/50">
      <div className="mb-2 flex items-center justify-between text-[13px] font-medium text-gray-500">{title}<ChevronRight className="h-4 w-4 text-gray-300 group-hover:text-gray-500" aria-hidden /></div>
      <dl className="space-y-1 text-[13px]">
        {lines.map(([label, value]) => <div key={label} className="flex justify-between gap-2"><dt className="text-gray-600">{label}</dt><dd className="font-medium tabular-nums text-gray-900">{value}</dd></div>)}
      </dl>
    </Link>
  );
}

function Overview({ filters }) {
  const { data: o, meta, error, isLoading, refreshing, refresh } = useOwnerData("/api/owner/overview", filters);
  const go = (path) => ownerUrl(path, filters);
  const sales = o?.sales.data, fin = o?.finance.data, pat = o?.patients.data, surg = o?.surgery.data;
  const single = filters.from === filters.to;
  const books = meta?.entity && meta.entity !== "ALL" ? ENTITIES[meta.entity]?.label : "Combined books";
  const B = (name, children, className) => <Block block={o?.[name]} refresh={refresh} loading={isLoading} className={className}>{children}</Block>;

  return (
    <>
      <section className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-base font-semibold text-gray-900">{greeting()} <span className="font-normal text-gray-500">· {todayText()}</span> {books && <Badge tone="indigo" className="ml-1 align-middle">{books}</Badge>}</p>
          {o ? <p className="mt-1 text-sm text-gray-700">{summary(o, filters)}</p> : isLoading && <Skeleton className="mt-2 h-4 w-96 max-w-full" />}
        </div>
        <Updated meta={meta} onRefresh={refresh} busy={refreshing} />
      </section>
      {error && <ErrorState className="mb-4" description={error.message} onRetry={refresh} />}
      <form action="/owner/assistant" className="mb-4 flex items-center gap-2 rounded-xl border border-gray-200 bg-white p-2 pl-3">
        <Sparkles size={16} className="shrink-0 text-blue-600" aria-hidden />
        <label htmlFor="ask-overview" className="sr-only">Ask the assistant</label>
        <input id="ask-overview" name="q" required maxLength={2000} placeholder="Ask the assistant, e.g. Is mahine ka sabse zyada kamai wala din" className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-gray-400" />
        <button type="submit" className={buttonClass("primary", "sm")}>Ask</button>
      </form>

      <h2 className="sr-only">Money</h2>
      <KpiGrid className="mb-3">
        <KpiCard definitionId="revenue" format="money" value={sales?.revenue} previous={filters.compare ? sales?.previous.revenue : undefined} loading={isLoading} target={{ filters, metric: "revenue" }} href={go("/owner/finance/revenue")} />
        <KpiCard definitionId="cashCollected" format="money" value={sales?.cashCollected} previous={filters.compare ? sales?.previous.cashCollected : undefined} loading={isLoading} target={{ filters, metric: "cashCollected" }} href={go("/owner/finance/revenue")}
          note={sales?.throughFinance ? `+ ${formatMoney(Math.round(sales.throughFinance))} through Bajaj/Fibe` : undefined} />
        <KpiCard definitionId="expensesBooks" format="money" value={fin?.expenses} previous={filters.compare ? fin?.previous?.expenses : undefined} goodWhen="down" loading={isLoading} href={go("/owner/finance")}
          note={o?.finance.error} />
        <KpiCard definitionId="profit" format="money" value={fin?.profit} previous={filters.compare ? fin?.previous?.profit : undefined} loading={isLoading} href={go("/owner/finance")}
          note={fin ? [`Income ${formatMoney(Math.round(fin.income))} − Expenses ${formatMoney(Math.round(fin.expenses))}`, `Cash profit ${formatMoney(Math.round(fin.cash.cashProfit))}`, ...(single ? [SINGLE_DAY_NOTE] : [])] : undefined} />
      </KpiGrid>

      <h2 className="sr-only">Patients</h2>
      <KpiGrid className="mb-3">
        <KpiCard definitionId="appointments" value={pat?.appointments} previous={filters.compare ? pat?.previous.appointments : undefined} loading={isLoading} target={{ filters, metric: "appointments" }} href={go("/owner/clinic/patients")} />
        <KpiCard label="Came" info="Appointments who came in (consulted)." value={pat?.consulted} previous={filters.compare ? pat?.previous.consulted : undefined} loading={isLoading} target={{ filters, metric: "consulted" }} href={go("/owner/clinic/patients")} note={pat ? `${pat.consultedRate ?? 0}% of appointments` : undefined} />
        <KpiCard label="Converted" info="Of those patients, the ones now booked, surgery booked or closed." value={pat?.converted} previous={filters.compare ? pat?.previous.converted : undefined} loading={isLoading} target={{ filters, metric: "converted" }} href={go("/owner/clinic/patients")} note={pat ? `${pat.convertedRate ?? 0}% of those who came` : undefined} />
        <KpiCard label="Surgeries done" info="Surgeries with a surgery date in the period (up to now)." value={surg?.surgeries} previous={filters.compare ? surg?.previous.surgeries : undefined} loading={isLoading} target={{ filters, metric: "surgeries" }} href={go("/owner/surgery")} />
      </KpiGrid>
      {pat?.appointments > 0 && (
        <div className="mb-4 flex h-2 overflow-hidden rounded-full bg-gray-100" role="img" aria-label={`${pat.consulted} of ${pat.appointments} came, ${pat.converted} converted`}>
          <div className="bg-blue-600" style={{ width: `${(pat.converted / pat.appointments) * 100}%` }} />
          <div className="bg-blue-300" style={{ width: `${((pat.consulted - pat.converted) / pat.appointments) * 100}%` }} />
        </div>
      )}

      <div className="mb-4 grid gap-4 lg:grid-cols-3">
        <Panel title="Money earned per day" description={single ? "This month, the chosen day in dark blue" : "In the period"} className="lg:col-span-2">
          {B("trend", (t) => (
            <TrendChart label="Money earned per day" data={t.rows.map((r) => ({ bucket: r.key, revenue: single && r.key === filters.to ? 0 : r.revenue, day: single && r.key === filters.to ? r.revenue : 0 }))}
              series={[{ key: "revenue", label: "Money earned", stack: "a", color: single ? "#93c5fd" : undefined }, ...(single ? [{ key: "day", label: filters.preset === "today" ? "Today" : "Chosen day", stack: "a", color: "#2563eb" }] : [])]} />
          ), "h-64")}
          {o?.bestDay.data?.rows[0] && <p className="mt-2 text-xs text-gray-500">Best day this month: {o.bestDay.data.rows[0].weekday}, {o.bestDay.data.rows[0].date.slice(8)} — {formatMoney(Math.round(o.bestDay.data.rows[0].revenue))}</p>}
        </Panel>
        <Panel title="Top people" description="Money from their patients in the period">
          <div className="space-y-4">
            {B("agents", (d) => <Leaders title="Agents" rows={d.rows} />)}
            {B("counsellors", (d) => <Leaders title="Counsellors" rows={d.rows} />)}
          </div>
        </Panel>
      </div>

      {B("attention", (a) => !a.items.length ? null : (
        <Panel title="Needs attention" className="mb-4" flush>
          <ul className="divide-y divide-gray-100">
            {a.items.map((i) => (
              <li key={i.key}>
                <Link href={i.href} className="flex items-center gap-3 px-4 py-2.5 text-[13px] hover:bg-gray-50 sm:px-5">
                  <AlertTriangle className="h-4 w-4 shrink-0 text-amber-500" aria-hidden />
                  <span className="min-w-0 flex-1 text-gray-800">{i.label}</span>
                  <span className="shrink-0 tabular-nums font-semibold text-gray-900">{formatCount(i.count)}</span>
                  {i.amount ? <span className="hidden shrink-0 tabular-nums text-gray-500 sm:inline">{formatMoney(Math.round(i.amount))}</span> : null}
                  <ChevronRight className="h-4 w-4 shrink-0 text-gray-300" aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
        </Panel>
      ), "h-32 mb-4")}

      <h2 className="mb-2 text-sm font-semibold text-gray-900">Departments</h2>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {B("marketing", (m) => <Tile title="Marketing" href={go("/owner/marketing")} lines={[["Ad payments", formatMoney(Math.round(m.adPayments))], ["Leads", formatCount(m.leads)], ["₹ per ₹1", m.roas === null ? "—" : `₹${m.roas}`]]} />)}
        {B("inventory", (i) => <Tile title="Inventory" href="/owner/inventory" lines={[["Low / out", `${formatCount(i.low)} / ${formatCount(i.out)}`], ["Expired", formatCount(i.expired)], ["Expiring 30 days", formatCount(i.expiring30)]]} />)}
        {o?.collab.data !== null && B("collab", (c) => <Tile title="Collab clinics" href={go("/owner/collab")} lines={[["Money earned", formatMoney(Math.round(c.revenue))], ["Open cases", formatCount(c.openCases)], ["Balance", c.net >= 0 ? `+${formatMoney(Math.round(c.net))}` : `−${formatMoney(Math.round(-c.net))}`]]} />)}
        {B("hr", (h) => <Tile title="HR" href={go("/owner/people")} lines={[["Candidates", formatCount(h.candidates)], ["Selected", formatCount(h.selected)], ["Joined", formatCount(h.joined)]]} />)}
        {B("team", (t) => <Tile title="Team" href="/owner/people/staff" lines={[["Active staff", formatCount(t.active)], ["Joined this month", formatCount(t.joinedThisMonth)], ["Doctors", formatCount(t.byGroup.doctors || 0)]]} />)}
      </div>
    </>
  );
}

export default function OwnerDashboard() {
  return (
    <OwnerPage title="Overview" description="How the business is doing." defaultPreset="today">
      {({ filters }) => <Overview filters={filters} />}
    </OwnerPage>
  );
}
