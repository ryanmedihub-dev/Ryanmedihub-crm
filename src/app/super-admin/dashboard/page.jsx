"use client";

import { useEffect, useRef, useState, useCallback } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { ChevronRight, RefreshCw } from "lucide-react";
import SuperAdminSidebar from "@/components/Sidebars/SuperAdminSidebar";
import { Button, ErrorState, Skeleton, inputClass } from "@/components/ui";
import { ALL_BRANCHES } from "@/lib/branches";

const BRANCHES    = ["All", ...ALL_BRANCHES];
const DATE_RANGES = ["Today", "Yesterday", "Last 7 Days", "Last 30 Days", "Custom"];

const rupee = (n) =>
  new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(n || 0);

const fmt = (n) => new Intl.NumberFormat("en-IN").format(n || 0);

function buildDateRange(range, custom) {
  const now = new Date();
  let from = new Date(), to = new Date();
  to.setHours(23, 59, 59, 999);

  if (range === "Today") {
    from.setHours(0, 0, 0, 0);
  } else if (range === "Yesterday") {
    from = new Date(now); from.setDate(from.getDate() - 1); from.setHours(0, 0, 0, 0);
    to   = new Date(from); to.setHours(23, 59, 59, 999);
  } else if (range === "Last 7 Days") {
    from = new Date(now); from.setDate(from.getDate() - 6); from.setHours(0, 0, 0, 0);
  } else if (range === "Last 30 Days") {
    from = new Date(now); from.setDate(from.getDate() - 29); from.setHours(0, 0, 0, 0);
  } else if (range === "Custom" && custom.from) {
    from = new Date(custom.from); from.setHours(0, 0, 0, 0);
    to   = custom.to ? new Date(custom.to) : new Date(custom.from);
    to.setHours(23, 59, 59, 999);
  }
  return { from: from.toISOString(), to: to.toISOString() };
}

const DailyRevenueChart = dynamic(() => import("@/components/reports/DailyRevenueChart"), {
  ssr: false,
  loading: () => <Skeleton className="h-full w-full" />,
});

const pctOf = (n, d) => (d > 0 ? Math.round((n / d) * 100) : 0);

function Panel({ title, meta, children, className = "", action }) {
  return (
    <section className={`bg-white border border-gray-200 rounded-xl p-5 min-w-0 ${className}`}>
      <header className="flex items-baseline justify-between gap-3 mb-4">
        <h2 className="text-sm font-semibold text-gray-900">{title}</h2>
        {meta && <p className="text-xs text-gray-500 truncate">{meta}</p>}
        {action}
      </header>
      {children}
    </section>
  );
}

// Ranked magnitude rows: one hue, the value and share in text (never colour alone).
function BarList({ rows, total, format = rupee, empty }) {
  if (!rows.length) return <p className="py-8 text-center text-sm text-gray-500">{empty}</p>;
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <ul className="space-y-3">
      {rows.map((r) => (
        <li key={r.label}>
          <div className="flex items-baseline justify-between gap-3 text-[13px]">
            <span className="truncate text-gray-700">{r.label}</span>
            <span className="whitespace-nowrap tabular-nums font-medium text-gray-900">
              {format(r.value)}
              {total > 0 && <span className="ml-1.5 text-xs font-normal text-gray-500">{pctOf(r.value, total)}%</span>}
            </span>
          </div>
          {r.note && <p className="text-xs text-gray-500">{r.note}</p>}
          <div className="mt-1.5 h-1.5 rounded-full bg-gray-100 overflow-hidden" aria-hidden>
            <div className="h-full rounded-full bg-indigo-500" style={{ width: `${(r.value / max) * 100}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

function DashboardSkeleton() {
  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-4" aria-busy="true" aria-label="Loading dashboard">
      <Skeleton className="xl:col-span-8 h-72" />
      <Skeleton className="xl:col-span-4 h-72" />
      <Skeleton className="xl:col-span-8 h-80" />
      <Skeleton className="xl:col-span-4 h-80" />
      <Skeleton className="xl:col-span-4 h-56" />
      <Skeleton className="xl:col-span-4 h-56" />
      <Skeleton className="xl:col-span-4 h-56" />
    </div>
  );
}

export default function SuperAdminDashboard() {
  const [branch, setBranch] = useState("All");
  const [dateRange, setDateRange] = useState("Today");
  const [custom, setCustom] = useState({ from: "", to: "" });
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [finance, setFinance] = useState(null);
  const [financeLoading, setFinanceLoading] = useState(true);
  const reqId = useRef(0);

  const fetchFinance = useCallback(async () => {
    setFinanceLoading(true);
    try {
      const bq = branch !== "All" ? `?branch=${encodeURIComponent(branch)}` : "";
      const [recRes, payRes] = await Promise.all([fetch(`/api/receivables/summary${bq}`), fetch(`/api/payables/summary${bq}`)]);
      const [recJson, payJson] = await Promise.all([recRes.json(), payRes.json()]);
      setFinance({ receivable: recJson.success ? recJson.overall : null, payable: payJson.success ? payJson.overall : null });
    } catch {
      setFinance(null);
    } finally {
      setFinanceLoading(false);
    }
  }, [branch]);

  useEffect(() => { fetchFinance(); }, [fetchFinance]);

  const fetchData = useCallback(async () => {
    if (dateRange === "Custom" && !custom.from) return;
    const id = ++reqId.current;
    setLoading(true);
    setError(null);
    try {
      const { from, to } = buildDateRange(dateRange, custom);
      const res = await fetch("/api/super-admin/dashboard", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ branch, from, to }),
      });
      const json = await res.json();
      if (id !== reqId.current) return;
      if (json.success) setData(json);
      else setError(json.message || "Couldn't load the dashboard");
    } catch {
      if (id === reqId.current) setError("Network error. Check the connection and try again.");
    } finally {
      if (id === reqId.current) setLoading(false);
    }
  }, [branch, dateRange, custom]);

  useEffect(() => { fetchData(); }, [fetchData]);

  const d = data || {};
  const period = `${dateRange === "Custom" && custom.from ? `${custom.from} → ${custom.to || custom.from}` : dateRange}${branch !== "All" ? ` · ${branch}` : ""}`;
  const funnel = [
    { label: "Leads", value: d.totalLeads || 0 },
    { label: "Appointments", value: d.appointments || 0 },
    { label: "Visited (counselled)", value: d.visited || 0 },
    { label: "Converted (ready)", value: d.converted || 0 },
    { label: "Surgeries", value: d.surgeries || 0 },
  ];
  const funnelMax = Math.max(1, ...funnel.map((f) => f.value));
  const iv = { total: d.totalInterviews || 0, sel: d.selectedInterviews || 0, rej: d.rejectedInterviews || 0, sch: d.scheduledInterviews || 0 };

  return (
    <section className="flex min-h-screen">
      <SuperAdminSidebar />

      <main className="flex-1 min-w-0 px-4 py-6 sm:px-6 lg:px-8 lg:py-7">
        <div className="max-w-[1500px] space-y-5">
          <header className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
            <div>
              <h1 className="text-xl font-semibold tracking-tight text-gray-900">Overview</h1>
              <p className="mt-1 text-sm text-gray-500">Patients, money, people and stock across every branch.</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select aria-label="Branch" value={branch} onChange={(e) => setBranch(e.target.value)} className={inputClass(false, "w-auto pr-8")}>
                {BRANCHES.map((b) => <option key={b} value={b}>{b === "All" ? "All branches" : b}</option>)}
              </select>
              <div role="group" aria-label="Period" className="inline-flex flex-wrap min-h-9 p-0.5 rounded-lg border border-gray-200 bg-gray-100/70">
                {DATE_RANGES.map((r) => (
                  <button key={r} type="button" aria-pressed={dateRange === r} onClick={() => setDateRange(r)}
                    className={`h-8 px-2.5 rounded-md text-[13px] whitespace-nowrap transition-[background-color,color,box-shadow] duration-150 ${dateRange === r ? "bg-white text-indigo-700 font-medium shadow-xs ring-1 ring-gray-200" : "text-gray-500 hover:text-gray-900"}`}>
                    {r}
                  </button>
                ))}
              </div>
              <Button size="icon" aria-label="Refresh" title="Refresh" onClick={() => { fetchData(); fetchFinance(); }} disabled={loading}>
                <RefreshCw className={`w-4 h-4 ${loading && data ? "animate-spin" : ""}`} aria-hidden />
              </Button>
            </div>
          </header>

          {dateRange === "Custom" && (
            <div className="expand-in flex flex-wrap items-center gap-2">
              <input type="date" aria-label="From" value={custom.from} max={custom.to || undefined} onChange={(e) => setCustom((p) => ({ ...p, from: e.target.value }))} className={inputClass(false, "w-auto")} />
              <span className="text-sm text-gray-400">to</span>
              <input type="date" aria-label="To" value={custom.to} min={custom.from || undefined} onChange={(e) => setCustom((p) => ({ ...p, to: e.target.value }))} className={inputClass(false, "w-auto")} />
              {!custom.from && <span className="text-xs text-gray-500">Pick a start date to load the period.</span>}
            </div>
          )}

          {error && !data ? (
            <div className="bg-white border border-gray-200 rounded-xl"><ErrorState description={error} onRetry={fetchData} /></div>
          ) : !data ? (
            <DashboardSkeleton />
          ) : (
            <div className={`grid grid-cols-1 xl:grid-cols-12 gap-4 transition-opacity duration-150 ${loading ? "opacity-60" : ""}`} aria-busy={loading || undefined}>
              {error && (
                <p role="alert" className="xl:col-span-12 text-sm text-rose-700">{error} Showing the last loaded figures.</p>
              )}

              {/* Patient funnel */}
              <Panel title="Patient funnel" meta={period} className="xl:col-span-8">
                <ol className="space-y-3">
                  {funnel.map((f, i) => {
                    const prev = funnel[i - 1];
                    return (
                      <li key={f.label} className="grid grid-cols-[9.5rem_minmax(0,1fr)_4.5rem] sm:grid-cols-[11rem_minmax(0,1fr)_5rem_5.5rem] items-center gap-3">
                        <span className="text-[13px] text-gray-700 truncate">{f.label}</span>
                        <div className="h-7 rounded-md bg-gray-100 overflow-hidden" aria-hidden>
                          <div className="h-full rounded-md bg-indigo-500/85" style={{ width: `${Math.max(f.value ? 1.5 : 0, (f.value / funnelMax) * 100)}%` }} />
                        </div>
                        <span className="text-right text-sm font-semibold tabular-nums text-gray-900">{fmt(f.value)}</span>
                        <span className="hidden sm:block text-right text-xs tabular-nums text-gray-500">
                          {prev ? (prev.value ? `${pctOf(f.value, prev.value)}% of prev` : "—") : ""}
                        </span>
                      </li>
                    );
                  })}
                </ol>
                <p className="mt-4 pt-3 border-t border-gray-100 text-xs text-gray-500">
                  <span className="font-medium text-gray-700 tabular-nums">{fmt(d.notConverted)}</span> marked not converted in the period.
                </p>
              </Panel>

              {/* Money */}
              <Panel title="Money" meta={period} className="xl:col-span-4">
                <p className="text-[13px] text-gray-500">Amount received</p>
                <p className="mt-1 text-3xl font-semibold tracking-tight tabular-nums text-gray-900">{rupee(d.totalAmount)}</p>
                <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 text-[13px]">
                  <div><dt className="text-gray-500">Medicine sales</dt><dd className="font-medium tabular-nums text-gray-900">{rupee(d.medicineAmount)}</dd></div>
                  <div><dt className="text-gray-500">PRP + GFC</dt><dd className="font-medium tabular-nums text-gray-900">{rupee(d.prp?.totalRevenue)}</dd></div>
                </dl>
                <div className="mt-4 pt-4 border-t border-gray-100">
                  <p className="text-xs font-medium text-gray-500 mb-2">Outstanding now (not period-bound)</p>
                  {financeLoading && !finance ? (
                    <div className="space-y-2"><Skeleton className="h-9" /><Skeleton className="h-9" /></div>
                  ) : (
                    <ul className="divide-y divide-gray-100 -mx-1">
                      <li>
                        <Link href="/admin/assets?section=receivables" className="group flex items-center justify-between gap-3 px-1 py-2 rounded-md hover:bg-gray-50">
                          <span className="text-[13px] text-gray-700">To receive <span className="text-xs text-gray-500">· {fmt(finance?.receivable?.count)} open</span></span>
                          <span className="flex items-center gap-1 text-sm font-medium tabular-nums text-gray-900">{rupee(finance?.receivable?.totalPending)}<ChevronRight className="w-3.5 h-3.5 text-gray-300 group-hover:text-gray-500" aria-hidden /></span>
                        </Link>
                      </li>
                      <li>
                        <Link href="/admin/liabilities?section=payables" className="group flex items-center justify-between gap-3 px-1 py-2 rounded-md hover:bg-gray-50">
                          <span className="text-[13px] text-gray-700">To pay <span className="text-xs text-gray-500">· {fmt(finance?.payable?.count)} open</span></span>
                          <span className="flex items-center gap-1 text-sm font-medium tabular-nums text-gray-900">{rupee(finance?.payable?.totalPending)}<ChevronRight className="w-3.5 h-3.5 text-gray-300 group-hover:text-gray-500" aria-hidden /></span>
                        </Link>
                      </li>
                    </ul>
                  )}
                </div>
              </Panel>

              {/* Daily revenue */}
              <Panel title="Daily revenue" meta={period} className="xl:col-span-8">
                <div className="h-64">
                  {(d.perDay?.length || 0) > 1 ? (
                    <DailyRevenueChart data={d.perDay} />
                  ) : (
                    <div className="h-full grid place-items-center text-center">
                      <div>
                        <p className="text-3xl font-semibold tracking-tight tabular-nums text-gray-900">{rupee(d.perDay?.[0]?.total ?? d.totalAmount)}</p>
                        <p className="mt-1 text-sm text-gray-500">received in a single day. Pick a longer period to see the trend.</p>
                        <div className="mt-3 inline-flex gap-1.5">
                          {["Last 7 Days", "Last 30 Days"].map((r) => <Button key={r} size="sm" onClick={() => setDateRange(r)}>{r}</Button>)}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </Panel>

              <Panel title="Revenue by procedure" meta="Selected period" className="xl:col-span-4">
                <BarList
                  rows={[...(d.techniqueWise || [])].sort((a, b) => b.total - a.total).map((t) => ({ label: t.procedure, value: t.total, note: `${fmt(t.count)} transactions` }))}
                  total={d.totalAmount || 0}
                  empty="No revenue in this period."
                />
              </Panel>

              <Panel title="Payment methods" meta="Selected period" className="xl:col-span-4">
                <BarList
                  rows={[...(d.byMethod || [])].sort((a, b) => b.total - a.total).map((m) => ({ label: (m.method || "other").replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase()), value: m.total, note: `${fmt(m.count)} transactions` }))}
                  total={(d.byMethod || []).reduce((s, m) => s + m.total, 0)}
                  empty="No payments in this period."
                />
              </Panel>

              <Panel title="PRP & GFC" meta="Selected period" className="xl:col-span-4">
                <div className="grid grid-cols-2 gap-px bg-gray-100 rounded-lg overflow-hidden border border-gray-100">
                  {[["PRP", d.prp?.prpSessions, d.prp?.prpRevenue], ["GFC", d.prp?.gfcSessions, d.prp?.gfcRevenue]].map(([k, n, amt]) => (
                    <div key={k} className="bg-white px-4 py-3">
                      <p className="text-[13px] text-gray-500">{k} sessions</p>
                      <p className="mt-0.5 text-xl font-semibold tabular-nums text-gray-900">{fmt(n)}</p>
                      <p className="text-xs text-gray-500 tabular-nums">{rupee(amt)}</p>
                    </div>
                  ))}
                </div>
                <p className="mt-3 text-xs text-gray-500">
                  {fmt(d.prp?.totalSessions)} sessions · {rupee(d.prp?.totalRevenue)} combined.{" "}
                  <Link href="/admin/prp" className="text-indigo-700 hover:underline underline-offset-2">Open sessions</Link>
                </p>
              </Panel>

              <Panel title="Recruitment" meta="Selected period" className="xl:col-span-4">
                <p className="flex items-baseline gap-2"><span className="text-2xl font-semibold tabular-nums text-gray-900">{fmt(iv.total)}</span><span className="text-[13px] text-gray-500">candidates</span></p>
                <div className="mt-3 flex h-2 gap-0.5 rounded-full overflow-hidden bg-gray-100" aria-hidden>
                  {iv.sel > 0 && <div className="bg-emerald-500" style={{ width: `${pctOf(iv.sel, iv.total)}%` }} />}
                  {iv.sch > 0 && <div className="bg-amber-400" style={{ width: `${pctOf(iv.sch, iv.total)}%` }} />}
                  {iv.rej > 0 && <div className="bg-rose-400" style={{ width: `${pctOf(iv.rej, iv.total)}%` }} />}
                </div>
                <dl className="mt-3 grid grid-cols-3 gap-2 text-[13px]">
                  {[["Selected", iv.sel, "bg-emerald-500"], ["Scheduled", iv.sch, "bg-amber-400"], ["Rejected", iv.rej, "bg-rose-400"]].map(([l, v, c]) => (
                    <div key={l}>
                      <dt className="flex items-center gap-1.5 text-gray-500"><span className={`w-2 h-2 rounded-full ${c}`} aria-hidden />{l}</dt>
                      <dd className="font-medium tabular-nums text-gray-900">{fmt(v)} <span className="text-xs font-normal text-gray-500">{pctOf(v, iv.total)}%</span></dd>
                    </div>
                  ))}
                </dl>
              </Panel>

              <Panel title="Staff by role" meta={`${fmt(d.totalStaff)} active`} className="xl:col-span-6">
                <BarList
                  rows={Object.entries(d.staffBreakdown || {}).sort((a, b) => b[1] - a[1]).map(([role, n]) => ({ label: role, value: n }))}
                  total={d.totalStaff || 0}
                  format={fmt}
                  empty="No staff data."
                />
              </Panel>

              <Panel title="Inventory" meta="Current stock" className="xl:col-span-6">
                <dl className="grid grid-cols-3 gap-px bg-gray-100 rounded-lg overflow-hidden border border-gray-100">
                  {[["Items", fmt(d.totalStockItems)], ["Units", fmt(d.totalStockQty)], ["Value (MRP × qty)", rupee(d.totalStockValue)]].map(([l, v]) => (
                    <div key={l} className="bg-white px-4 py-3 min-w-0">
                      <dt className="text-[13px] text-gray-500 truncate">{l}</dt>
                      <dd className="mt-0.5 text-xl font-semibold tabular-nums text-gray-900 truncate">{v}</dd>
                    </div>
                  ))}
                </dl>
                <p className="mt-3 text-xs text-gray-500">
                  <Link href="/super-admin/stocks" className="text-indigo-700 hover:underline underline-offset-2">Open stock</Link>
                </p>
              </Panel>
            </div>
          )}
        </div>
      </main>
    </section>
  );
}
