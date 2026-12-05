"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { ArrowDownRight, ArrowRight, ArrowUpRight, RefreshCw } from "lucide-react";
import SuperAdminSidebar from "@/components/Sidebars/SuperAdminSidebar";
import { Button, ErrorState, Skeleton, inputClass } from "@/components/ui";
import SmartSelect from "@/components/ui/SmartSelect";
import useBooksBranches from "@/lib/useBooksBranches";
import { useSession } from "next-auth/react";

const PERIODS = [
  { id: "today", label: "Today", prev: "yesterday" },
  { id: "7d", label: "7 days", prev: "previous 7 days" },
  { id: "30d", label: "30 days", prev: "previous 30 days" },
  { id: "month", label: "This month", prev: "same days last month" },
  { id: "custom", label: "Custom", prev: "previous period" },
];
const PERIOD_KEY = "sa-dashboard-period";

const rupee = (n) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(n || 0);
const num = (n) => new Intl.NumberFormat("en-IN").format(n || 0);
const pct = (n, d) => (d > 0 ? Math.round((n / d) * 100) : 0);
const title = (s) => String(s || "other").replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());

const startOfDay = (d) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
const endOfDay = (d) => { const x = new Date(d); x.setHours(23, 59, 59, 999); return x; };

// Current window and the equally long window right before it (for the deltas).
function ranges(period, custom) {
  const now = new Date();
  let from, to = endOfDay(now), prevFrom, prevTo;
  if (period === "today") from = startOfDay(now);
  else if (period === "7d") { from = startOfDay(now); from.setDate(from.getDate() - 6); }
  else if (period === "30d") { from = startOfDay(now); from.setDate(from.getDate() - 29); }
  else if (period === "month") {
    from = startOfDay(new Date(now.getFullYear(), now.getMonth(), 1));
    prevFrom = startOfDay(new Date(now.getFullYear(), now.getMonth() - 1, 1));
    prevTo = endOfDay(new Date(now.getFullYear(), now.getMonth() - 1, Math.min(now.getDate(), new Date(now.getFullYear(), now.getMonth(), 0).getDate())));
  } else {
    if (!custom.from) return null;
    from = startOfDay(custom.from);
    to = endOfDay(custom.to || custom.from);
  }
  if (!prevFrom) {
    prevTo = new Date(from.getTime() - 1);
    prevFrom = new Date(prevTo.getTime() - (to.getTime() - from.getTime()));
  }
  return { cur: { from: from.toISOString(), to: to.toISOString() }, prev: { from: prevFrom.toISOString(), to: prevTo.toISOString() } };
}

const DailyRevenueChart = dynamic(() => import("@/components/reports/DailyRevenueChart"), {
  ssr: false,
  loading: () => <Skeleton className="h-full w-full" />,
});

/* ── building blocks ─────────────────────────────────────── */

function Card({ title, meta, action, children, className = "" }) {
  return (
    <section className={`min-w-0 rounded-xl border border-gray-200 bg-white p-5 ${className}`}>
      <header className="mb-4 flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-gray-900">{title}</h2>
          {meta && <p className="mt-0.5 truncate text-xs text-gray-500">{meta}</p>}
        </div>
        {action}
      </header>
      {children}
    </section>
  );
}

function CardLink({ href, children }) {
  return (
    <Link href={href} className="group inline-flex shrink-0 items-center gap-1 text-xs font-medium text-indigo-700 hover:text-indigo-800">
      {children}
      <ArrowRight className="h-3.5 w-3.5 transition-transform duration-150 group-hover:translate-x-0.5" aria-hidden />
    </Link>
  );
}

// Change vs the previous window, always spelled out in text (not colour alone).
function Delta({ cur, prev, prevLabel }) {
  if (prev === undefined) return <span className="inline-block h-4 w-24 rounded bg-gray-100 animate-pulse" aria-hidden />;
  if (!prev && !cur) return <span className="text-xs text-gray-500">No activity in the {prevLabel} either</span>;
  if (!prev) return <span className="text-xs text-gray-500">None in the {prevLabel}</span>;
  const change = Math.round(((cur - prev) / prev) * 100);
  const up = change > 0, flat = change === 0;
  const Icon = up ? ArrowUpRight : ArrowDownRight;
  return (
    <span className="inline-flex flex-wrap items-center gap-x-1.5 text-xs">
      <span className={`inline-flex items-center gap-0.5 font-medium tabular-nums ${flat ? "text-gray-600" : up ? "text-emerald-700" : "text-rose-700"}`}>
        {!flat && <Icon className="h-3.5 w-3.5" aria-hidden />}
        {flat ? "No change" : `${up ? "+" : ""}${change}%`}
      </span>
      <span className="text-gray-500">vs {prevLabel}</span>
    </span>
  );
}

function Kpi({ label, value, sub, delta }) {
  return (
    <div className="min-w-0 bg-white px-5 py-4">
      <p className="text-[13px] text-gray-500">{label}</p>
      <p className="mt-1 truncate text-2xl font-semibold tracking-tight tabular-nums text-gray-900">{value}</p>
      <div className="mt-1.5 min-h-4">{delta}</div>
      {sub && <p className="mt-1 truncate text-xs text-gray-500">{sub}</p>}
    </div>
  );
}

// Ranked rows: one hue; value and share in text.
function Ranked({ rows, total, format = rupee, empty, limit = 6 }) {
  if (!rows.length) return <p className="py-8 text-center text-sm text-gray-500">{empty}</p>;
  const shown = rows.slice(0, limit);
  const rest = rows.slice(limit);
  if (rest.length) shown.push({ label: `${rest.length} more`, value: rest.reduce((s, r) => s + r.value, 0), muted: true });
  const max = Math.max(1, ...shown.map((r) => r.value));
  return (
    <ul className="space-y-3">
      {shown.map((r) => (
        <li key={r.label}>
          <div className="flex items-baseline justify-between gap-3 text-[13px]">
            <span className={`truncate ${r.muted ? "text-gray-500" : "text-gray-700"}`}>
              {r.label}
              {r.note && <span className="ml-1.5 text-xs text-gray-500">{r.note}</span>}
            </span>
            <span className="whitespace-nowrap font-medium tabular-nums text-gray-900">
              {format(r.value)}
              {total > 0 && <span className="ml-1.5 inline-block w-8 text-right text-xs font-normal text-gray-500">{pct(r.value, total)}%</span>}
            </span>
          </div>
          <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-gray-100" aria-hidden>
            <div className={`h-full rounded-full ${r.muted ? "bg-gray-300" : "bg-indigo-500"}`} style={{ width: `${(r.value / max) * 100}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

function Stat({ label, value, sub }) {
  return (
    <div className="min-w-0">
      <dt className="truncate text-[13px] text-gray-500">{label}</dt>
      <dd className="mt-0.5 truncate text-lg font-semibold tabular-nums text-gray-900">{value}</dd>
      {sub && <p className="truncate text-xs text-gray-500">{sub}</p>}
    </div>
  );
}

function DashboardSkeleton() {
  return (
    <div className="space-y-4" aria-busy="true" aria-label="Loading dashboard">
      <Skeleton className="h-32 rounded-xl" />
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <Skeleton className="h-80 rounded-xl xl:col-span-8" />
        <Skeleton className="h-80 rounded-xl xl:col-span-4" />
        <Skeleton className="h-72 rounded-xl xl:col-span-7" />
        <Skeleton className="h-72 rounded-xl xl:col-span-5" />
      </div>
    </div>
  );
}

/* ── page ────────────────────────────────────────────────── */

export default function SuperAdminDashboard() {
  // Ryan / La Dolce view: patient counts follow the books, leads cannot (no clinic on a lead),
  // so leads stay all-books and the lead-to-surgery rate is not shown.
  const { data: session } = useSession();
  const books = session?.user?.activeEntity || session?.user?.entity;
  const singleBooks = books === "RYAN" || books === "LADOLCE";
  const booksBranches = useBooksBranches(); // Branch dropdown: active books' branches only
  const [branch, setBranch] = useState("All");
  const [period, setPeriod] = useState("30d");
  const [custom, setCustom] = useState({ from: "", to: "" });
  const [data, setData] = useState(null);
  const [prev, setPrev] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [finance, setFinance] = useState(null);
  const [updatedAt, setUpdatedAt] = useState(null);
  const reqId = useRef(0);

  // Remember the period per viewer.
  useEffect(() => {
    try { const p = localStorage.getItem(PERIOD_KEY); if (p && PERIODS.some((x) => x.id === p && p !== "custom")) setPeriod(p); } catch {}
  }, []);
  const choosePeriod = (p) => {
    setPeriod(p);
    try { if (p !== "custom") localStorage.setItem(PERIOD_KEY, p); } catch {}
  };

  const win = useMemo(() => ranges(period, custom), [period, custom]);

  const load = useCallback(async () => {
    if (!win) return;
    const id = ++reqId.current;
    setLoading(true);
    setError(null);
    setPrev(null);
    const post = (r) =>
      fetch("/api/super-admin/dashboard", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ branch, ...r }),
      }).then((res) => res.json());
    const bq = branch !== "All" ? `?branch=${encodeURIComponent(branch)}` : "";

    // Outstanding balances are not period-bound; load alongside.
    Promise.all([fetch(`/api/receivables/summary${bq}`).then((r) => r.json()), fetch(`/api/payables/summary${bq}`).then((r) => r.json())])
      .then(([rec, pay]) => { if (id === reqId.current) setFinance({ rec: rec.success ? rec.overall : null, pay: pay.success ? pay.overall : null }); })
      .catch(() => { if (id === reqId.current) setFinance({ rec: null, pay: null }); });

    // Previous window only feeds the deltas; it never blocks the page.
    post(win.prev).then((j) => { if (id === reqId.current) setPrev(j.success ? j : {}); }).catch(() => { if (id === reqId.current) setPrev({}); });

    try {
      const json = await post(win.cur);
      if (id !== reqId.current) return;
      if (json.success) { setData(json); setUpdatedAt(new Date()); }
      else setError(json.message || "Couldn't load the dashboard");
    } catch {
      if (id === reqId.current) setError("Network error. Check the connection and try again.");
    } finally {
      if (id === reqId.current) setLoading(false);
    }
  }, [branch, win]);

  useEffect(() => { load(); }, [load]);

  const d = data || {};
  const p = prev; // undefined fields → Delta shows a placeholder while it loads
  const pv = (k) => (p ? p[k] ?? 0 : undefined);
  const prevLabel = PERIODS.find((x) => x.id === period)?.prev;
  const periodText = period === "custom" && custom.from
    ? `${custom.from}${custom.to && custom.to !== custom.from ? ` to ${custom.to}` : ""}`
    : PERIODS.find((x) => x.id === period)?.label;
  const scope = `${periodText} · ${branch === "All" ? "All branches" : branch}`;

  const conversion = singleBooks ? null : pct(d.surgeries, d.totalLeads);
  const prevConversion = singleBooks ? undefined : p ? pct(p.surgeries, p.totalLeads) : undefined;

  const perDay = d.perDay || [];
  const activeDays = perDay.filter((x) => x.total > 0);
  const best = perDay.reduce((b, x) => (x.total > (b?.total || 0) ? x : b), null);
  const avgDay = perDay.length ? (d.totalAmount || 0) / perDay.length : 0;

  const funnel = [
    { label: singleBooks ? "Leads (all books)" : "Leads", value: d.totalLeads || 0, shared: singleBooks },
    { label: "Appointments", value: d.appointments || 0 },
    { label: "Visited", value: d.visited || 0 },
    { label: "Ready for surgery", value: d.converted || 0 },
    { label: "Surgeries", value: d.surgeries || 0 },
  ];
  const funnelMax = Math.max(1, ...funnel.map((f) => f.value));

  const methods = [...(d.byMethod || [])].sort((a, b) => b.total - a.total);
  const methodTotal = methods.reduce((s, m) => s + m.total, 0);

  const toReceive = finance?.rec?.totalPending || 0;
  const toPay = finance?.pay?.totalPending || 0;
  const net = toReceive - toPay;

  const iv = { total: d.totalInterviews || 0, sel: d.selectedInterviews || 0, sch: d.scheduledInterviews || 0, rej: d.rejectedInterviews || 0 };
  const staff = Object.entries(d.staffBreakdown || {}).sort((a, b) => b[1] - a[1]).map(([role, n]) => ({ label: role, value: n }));

  return (
    <section className="flex min-h-screen">
      <SuperAdminSidebar />

      <main className="min-w-0 flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-7">
        <div className="mx-auto max-w-[1440px] space-y-4">
          {/* Header */}
          <header className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
            <div>
              <h1 className="text-xl font-semibold tracking-tight text-gray-900">Overview</h1>
              <p className="mt-1 text-sm text-gray-500">
                {scope}
                {updatedAt && <span className="text-gray-400"> · updated {updatedAt.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}</span>}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <SmartSelect aria-label="Branch" value={branch} onChange={(e) => setBranch(e.target.value)} className={inputClass(false, "w-48")}>
                <option value="All">All branches</option>
                {booksBranches.map((b) => <option key={b} value={b}>{b}</option>)}
              </SmartSelect>
              <div role="group" aria-label="Period" className="inline-flex min-h-9 flex-wrap rounded-lg border border-gray-200 bg-gray-100/70 p-0.5">
                {PERIODS.map((x) => (
                  <button key={x.id} type="button" aria-pressed={period === x.id} onClick={() => choosePeriod(x.id)}
                    className={`h-8 whitespace-nowrap rounded-md px-3 text-[13px] transition-[background-color,color,box-shadow] duration-150 ${period === x.id ? "bg-white font-medium text-indigo-700 shadow-xs ring-1 ring-gray-200" : "text-gray-500 hover:text-gray-900"}`}>
                    {x.label}
                  </button>
                ))}
              </div>
              <Button size="icon" aria-label="Refresh" title="Refresh" onClick={load} disabled={loading}>
                <RefreshCw className={`h-4 w-4 ${loading && data ? "animate-spin" : ""}`} aria-hidden />
              </Button>
            </div>
          </header>

          {period === "custom" && (
            <div className="expand-in flex flex-wrap items-center gap-2">
              <input type="date" aria-label="From" value={custom.from} max={custom.to || undefined} onChange={(e) => setCustom((c) => ({ ...c, from: e.target.value }))} className={inputClass(false, "w-auto")} />
              <span className="text-sm text-gray-400">to</span>
              <input type="date" aria-label="To" value={custom.to} min={custom.from || undefined} onChange={(e) => setCustom((c) => ({ ...c, to: e.target.value }))} className={inputClass(false, "w-auto")} />
              {!custom.from && <span className="text-xs text-gray-500">Pick a start date to load the period.</span>}
            </div>
          )}

          {error && !data ? (
            <div className="rounded-xl border border-gray-200 bg-white"><ErrorState description={error} onRetry={load} /></div>
          ) : !data ? (
            <DashboardSkeleton />
          ) : (
            <div className={`space-y-4 transition-opacity duration-150 ${loading ? "opacity-60" : ""}`} aria-busy={loading || undefined}>
              {error && <p role="alert" className="text-sm text-rose-700">{error} Showing the last loaded figures.</p>}

              {/* KPI strip */}
              <div className="grid grid-cols-1 gap-px overflow-hidden rounded-xl border border-gray-200 bg-gray-200 sm:grid-cols-2 xl:grid-cols-4">
                <Kpi label="Revenue received" value={rupee(d.totalAmount)}
                  delta={<Delta cur={d.totalAmount} prev={pv("totalAmount")} prevLabel={prevLabel} />}
                  sub={`Medicine ${rupee(d.medicineAmount)} · PRP & GFC ${rupee(d.prp?.totalRevenue)}`} />
                <Kpi label="Surgeries" value={num(d.surgeries)}
                  delta={<Delta cur={d.surgeries} prev={pv("surgeries")} prevLabel={prevLabel} />}
                  sub={`${num(d.converted)} more marked ready`} />
                <Kpi label={singleBooks ? "New leads (all books)" : "New leads"} value={num(d.totalLeads)}
                  delta={<Delta cur={d.totalLeads} prev={pv("totalLeads")} prevLabel={prevLabel} />}
                  sub={`${num(d.appointments)} appointments booked`} />
                <Kpi label="Lead to surgery" value={singleBooks ? "—" : `${conversion}%`}
                  delta={singleBooks ? null : <Delta cur={conversion} prev={prevConversion} prevLabel={prevLabel} />}
                  sub={singleBooks ? "Leads aren't split by books" : `${num(d.notConverted)} marked not converted`} />
              </div>

              <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
                {/* Revenue trend */}
                <Card title="Daily revenue" meta={scope} className="xl:col-span-8"
                  action={<CardLink href="/super-admin/entries-report">Entries report</CardLink>}>
                  <dl className="mb-4 grid grid-cols-3 gap-4 border-b border-gray-100 pb-4">
                    <Stat label="Average per day" value={rupee(avgDay)} />
                    <Stat label="Best day" value={best ? rupee(best.total) : "None"} sub={best ? new Date(best.date).toLocaleDateString("en-IN", { weekday: "short", day: "2-digit", month: "short" }) : undefined} />
                    <Stat label="Days with revenue" value={`${activeDays.length} of ${perDay.length || 1}`} />
                  </dl>
                  <div className="h-60">
                    {perDay.length > 1 ? (
                      <DailyRevenueChart data={perDay} />
                    ) : (
                      <div className="grid h-full place-items-center text-center">
                        <div>
                          <p className="text-sm text-gray-500">A trend needs more than one day.</p>
                          <div className="mt-3 inline-flex gap-1.5">
                            {["7d", "30d"].map((id) => <Button key={id} size="sm" onClick={() => choosePeriod(id)}>Last {PERIODS.find((x) => x.id === id).label}</Button>)}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                </Card>

                {/* Cash position */}
                <Card title="Outstanding balances" meta="As of now, not limited to the period" className="xl:col-span-4">
                  {!finance ? (
                    <div className="space-y-3"><Skeleton className="h-16" /><Skeleton className="h-16" /><Skeleton className="h-12" /></div>
                  ) : (
                    <div className="space-y-3">
                      {[
                        { label: "To receive", sub: `${num(finance.rec?.count)} open receivables`, value: toReceive, href: "/admin/assets?section=receivables", bar: "bg-emerald-500" },
                        { label: "To pay", sub: `${num(finance.pay?.count)} open payables`, value: toPay, href: "/admin/liabilities?section=payables", bar: "bg-amber-500" },
                      ].map((r) => (
                        <Link key={r.label} href={r.href} className="group block rounded-lg border border-gray-200 px-4 py-3 transition-colors duration-150 hover:border-gray-300 hover:bg-gray-50">
                          <div className="flex items-baseline justify-between gap-3">
                            <span className="text-[13px] text-gray-600">{r.label}</span>
                            <span className="text-lg font-semibold tabular-nums text-gray-900">{rupee(r.value)}</span>
                          </div>
                          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-gray-100" aria-hidden>
                            <div className={`h-full rounded-full ${r.bar}`} style={{ width: `${pct(r.value, Math.max(toReceive, toPay))}%` }} />
                          </div>
                          <p className="mt-1.5 flex items-center justify-between text-xs text-gray-500">
                            {r.sub}
                            <ArrowRight className="h-3.5 w-3.5 text-gray-300 transition-colors group-hover:text-gray-500" aria-hidden />
                          </p>
                        </Link>
                      ))}
                      <div className="flex items-baseline justify-between gap-3 rounded-lg bg-gray-50 px-4 py-3">
                        <span className="text-[13px] text-gray-600">Net position</span>
                        <span className={`text-lg font-semibold tabular-nums ${net >= 0 ? "text-emerald-700" : "text-rose-700"}`}>
                          {net < 0 ? "−" : ""}{rupee(Math.abs(net))}
                          <span className="ml-1.5 text-xs font-normal text-gray-500">{net >= 0 ? "owed to you" : "you owe"}</span>
                        </span>
                      </div>
                    </div>
                  )}
                </Card>

                {/* Funnel */}
                <Card title="Patient pipeline" meta={scope} className="xl:col-span-7"
                  action={<CardLink href="/super-admin/leads">Leads</CardLink>}>
                  <ol className="space-y-2.5">
                    {funnel.map((f, i) => {
                      const before = funnel[i - 1];
                      return (
                        <li key={f.label} className="grid grid-cols-[8.5rem_minmax(0,1fr)_4rem] items-center gap-3 sm:grid-cols-[9.5rem_minmax(0,1fr)_4.5rem_6rem]">
                          <span className="truncate text-[13px] text-gray-700">{f.label}</span>
                          <div className="h-8 overflow-hidden rounded-md bg-gray-100" aria-hidden>
                            <div className="h-full rounded-md bg-indigo-500" style={{ width: `${Math.max(f.value ? 1.5 : 0, (f.value / funnelMax) * 100)}%`, opacity: 1 - i * 0.12 }} />
                          </div>
                          <span className="text-right text-sm font-semibold tabular-nums text-gray-900">{num(f.value)}</span>
                          <span className="hidden text-right text-xs tabular-nums text-gray-500 sm:block">
                            {before ? (before.shared ? "—" : before.value ? `${pct(f.value, before.value)}% of above` : "None above") : "Start"}
                          </span>
                        </li>
                      );
                    })}
                  </ol>
                </Card>

                {/* Revenue mix */}
                <Card title="Revenue by procedure" meta={periodText} className="xl:col-span-5">
                  <Ranked
                    rows={[...(d.techniqueWise || [])].sort((a, b) => b.total - a.total).map((t) => ({ label: t.procedure, value: t.total, note: `${num(t.count)}×` }))}
                    total={d.totalAmount || 0}
                    empty="No revenue in this period."
                  />
                </Card>

                {/* Payment methods: one stacked bar + legend table */}
                <Card title="How patients paid" meta={periodText} className="xl:col-span-4">
                  {!methods.length ? (
                    <p className="py-8 text-center text-sm text-gray-500">No payments in this period.</p>
                  ) : (
                    <>
                      <div className="flex h-2.5 gap-0.5 overflow-hidden rounded-full bg-gray-100" aria-hidden>
                        {methods.slice(0, 5).map((m, i) => (
                          <div key={m.method} className="bg-indigo-500" style={{ width: `${pct(m.total, methodTotal)}%`, opacity: 1 - i * 0.18 }} />
                        ))}
                      </div>
                      <ul className="mt-4 divide-y divide-gray-100">
                        {methods.slice(0, 6).map((m, i) => (
                          <li key={m.method} className="flex items-center justify-between gap-3 py-2 text-[13px]">
                            <span className="flex min-w-0 items-center gap-2 text-gray-700">
                              <span className="h-2 w-2 shrink-0 rounded-full bg-indigo-500" style={{ opacity: i < 5 ? 1 - i * 0.18 : 0.2 }} aria-hidden />
                              <span className="truncate">{title(m.method)}</span>
                            </span>
                            <span className="whitespace-nowrap font-medium tabular-nums text-gray-900">
                              {rupee(m.total)}<span className="ml-1.5 inline-block w-8 text-right text-xs font-normal text-gray-500">{pct(m.total, methodTotal)}%</span>
                            </span>
                          </li>
                        ))}
                      </ul>
                    </>
                  )}
                </Card>

                {/* PRP & GFC */}
                <Card title="PRP & GFC" meta={periodText} className="xl:col-span-4"
                  action={<CardLink href="/admin/prp">Sessions</CardLink>}>
                  <dl className="grid grid-cols-2 gap-4">
                    <Stat label="PRP sessions" value={num(d.prp?.prpSessions)} sub={rupee(d.prp?.prpRevenue)} />
                    <Stat label="GFC sessions" value={num(d.prp?.gfcSessions)} sub={rupee(d.prp?.gfcRevenue)} />
                  </dl>
                  <div className="mt-4 border-t border-gray-100 pt-3">
                    <div className="flex items-baseline justify-between text-[13px]">
                      <span className="text-gray-500">Combined</span>
                      <span className="font-medium tabular-nums text-gray-900">{num(d.prp?.totalSessions)} sessions · {rupee(d.prp?.totalRevenue)}</span>
                    </div>
                    <div className="mt-2"><Delta cur={d.prp?.totalRevenue || 0} prev={p ? p.prp?.totalRevenue || 0 : undefined} prevLabel={prevLabel} /></div>
                  </div>
                </Card>

                {/* Recruitment */}
                <Card title="Recruitment" meta={periodText} className="xl:col-span-4"
                  action={<CardLink href="/super-admin/interviews">Interviews</CardLink>}>
                  <p className="flex items-baseline gap-2">
                    <span className="text-2xl font-semibold tabular-nums text-gray-900">{num(iv.total)}</span>
                    <span className="text-[13px] text-gray-500">candidates</span>
                  </p>
                  <div className="mt-3 flex h-2 gap-0.5 overflow-hidden rounded-full bg-gray-100" aria-hidden>
                    {iv.sel > 0 && <div className="bg-emerald-500" style={{ width: `${pct(iv.sel, iv.total)}%` }} />}
                    {iv.sch > 0 && <div className="bg-amber-400" style={{ width: `${pct(iv.sch, iv.total)}%` }} />}
                    {iv.rej > 0 && <div className="bg-rose-400" style={{ width: `${pct(iv.rej, iv.total)}%` }} />}
                  </div>
                  <dl className="mt-3 grid grid-cols-3 gap-2 text-[13px]">
                    {[["Selected", iv.sel, "bg-emerald-500"], ["Scheduled", iv.sch, "bg-amber-400"], ["Rejected", iv.rej, "bg-rose-400"]].map(([l, v, c]) => (
                      <div key={l}>
                        <dt className="flex items-center gap-1.5 text-gray-500"><span className={`h-2 w-2 rounded-full ${c}`} aria-hidden />{l}</dt>
                        <dd className="font-medium tabular-nums text-gray-900">{num(v)} <span className="text-xs font-normal text-gray-500">{pct(v, iv.total)}%</span></dd>
                      </div>
                    ))}
                  </dl>
                </Card>

                {/* Team */}
                <Card title="Team" meta={`${num(d.totalStaff)} active staff`} className="xl:col-span-6"
                  action={<CardLink href="/super-admin/manage-users">Users</CardLink>}>
                  <Ranked rows={staff} total={d.totalStaff || 0} format={num} empty="No staff data." limit={5} />
                </Card>

                {/* Inventory */}
                <Card title="Inventory" meta="Current stock, all time" className="xl:col-span-6"
                  action={<CardLink href="/super-admin/stocks">Stock</CardLink>}>
                  <dl className="grid grid-cols-3 gap-4">
                    <Stat label="Items" value={num(d.totalStockItems)} />
                    <Stat label="Units on hand" value={num(d.totalStockQty)} />
                    <Stat label="Value at MRP" value={rupee(d.totalStockValue)} />
                  </dl>
                  <p className="mt-4 border-t border-gray-100 pt-3 text-xs text-gray-500">
                    Average {rupee(d.totalStockQty ? d.totalStockValue / d.totalStockQty : 0)} per unit at MRP.
                  </p>
                </Card>
              </div>
            </div>
          )}
        </div>
      </main>
    </section>
  );
}
