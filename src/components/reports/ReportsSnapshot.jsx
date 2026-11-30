"use client";

/*
 * Period snapshot for the reports pages: the figures behind the exports, for the same
 * period and branch the exports will use. Data: POST /api/admin/dashboard (admin,
 * super-admin, owner). The chart is loaded on demand so the reports list paints first.
 */

import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { ArrowDownRight, ArrowUpRight } from "lucide-react";
import { ErrorState, Skeleton } from "@/components/ui";
import { formatCurrency } from "@/lib/financeUI";

const DailyRevenueChart = dynamic(() => import("./DailyRevenueChart"), {
  ssr: false,
  loading: () => <Skeleton className="h-full w-full" />,
});

const toISO = (ymd, end) => {
  const [y, m, d] = ymd.split("-").map(Number);
  return new Date(y, m - 1, d, end ? 23 : 0, end ? 59 : 0, end ? 59 : 0, end ? 999 : 0).toISOString();
};

// Which fixed daily series the API can give for this period, and how to name it.
const trendFor = (preset) =>
  preset === "last7" ? ["last7Days", "Last 7 days"]
  : preset === "thisMonth" ? ["thisMonth", "This month"]
  : ["last30Days", "Last 30 days"];

function Delta({ value, show }) {
  if (!show || typeof value !== "number" || value === 0) return null;
  const up = value > 0;
  return (
    <span className={`inline-flex items-center text-xs font-medium tabular-nums ${up ? "text-emerald-700" : "text-rose-700"}`}>
      {up ? <ArrowUpRight className="w-3 h-3" aria-hidden /> : <ArrowDownRight className="w-3 h-3" aria-hidden />}
      {up ? "+" : ""}{value}%
      <span className="sr-only"> vs previous period</span>
    </span>
  );
}

export default function ReportsSnapshot({ branch, from, to, preset }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [nonce, setNonce] = useState(0);

  const allTime = !from;
  const f = from || "2015-01-01";
  const t = to || from || new Date().toISOString().slice(0, 10);

  useEffect(() => {
    let live = true;
    setLoading(true);
    setError("");
    fetch("/api/admin/dashboard", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ branch: branch || "All", from: toISO(f, false), to: toISO(t, true) }),
    })
      .then(async (r) => {
        const j = await r.json();
        if (!r.ok) throw new Error(j.error || "Could not load the snapshot");
        if (live) setData(j);
      })
      .catch((e) => live && setError(e.message))
      .finally(() => live && setLoading(false));
    return () => { live = false; };
  }, [branch, f, t, nonce]);

  const [trendKey, trendLabel] = trendFor(preset);
  const perDay = data?.[trendKey]?.perDay || [];
  const mix = [...(data?.amountByTechnique || [])].sort((a, b) => b.total - a.total);
  const top = mix.slice(0, 6);
  const rest = mix.slice(6).reduce((s, m) => s + m.total, 0);
  const mixRows = rest > 0 ? [...top, { method: "Other", total: rest }] : top;
  const mixMax = Math.max(1, ...mixRows.map((m) => m.total));
  const mixSum = mixRows.reduce((s, m) => s + m.total, 0);

  const appts = data?.appointment?.count || 0;
  const conv = appts ? Math.round(((data?.readyforSurgery?.count || 0) / appts) * 100) : 0;
  const kpis = [
    { label: "Revenue received", value: formatCurrency(data?.amountReceived?.total || 0), delta: data?.amountReceived?.growth },
    { label: "Appointments", value: appts.toLocaleString("en-IN"), delta: data?.appointment?.growth },
    { label: "Ready for surgery", value: (data?.readyforSurgery?.count || 0).toLocaleString("en-IN"), delta: data?.readyforSurgery?.growth, sub: appts ? `${conv}% of appointments` : null },
    { label: "Surgeries", value: (data?.surgeryPatient?.count || 0).toLocaleString("en-IN"), delta: data?.surgeryPatient?.growth },
  ];

  if (error) {
    return (
      <section className="bg-white border border-gray-200 rounded-xl">
        <ErrorState title="Couldn't load the period snapshot" description={error} onRetry={() => setNonce((n) => n + 1)} />
      </section>
    );
  }

  return (
    <section aria-label="Period snapshot" className="grid grid-cols-1 xl:grid-cols-12 gap-4" aria-busy={loading || undefined}>
      {/* KPIs: one strip, hairline-divided */}
      <div className="xl:col-span-12 grid grid-cols-2 lg:grid-cols-4 gap-px bg-gray-200 border border-gray-200 rounded-xl overflow-hidden">
        {kpis.map((k) => (
          <div key={k.label} className="bg-white px-5 py-4 min-w-0">
            <p className="text-[13px] text-gray-500 truncate">{k.label}</p>
            {loading && !data ? (
              <Skeleton className="h-7 w-28 mt-1.5" />
            ) : (
              <p className={`mt-1 text-2xl font-semibold tracking-tight tabular-nums text-gray-900 whitespace-nowrap transition-opacity duration-150 ${loading ? "opacity-50" : ""}`}>{k.value}</p>
            )}
            <p className="mt-1 flex items-center gap-2 text-xs text-gray-500 min-h-4">
              <Delta value={k.delta} show={!allTime && !loading} />
              {k.sub && <span className="truncate">{k.sub}</span>}
              {!allTime && !k.sub && typeof k.delta === "number" && k.delta !== 0 && !loading && <span>vs previous period</span>}
            </p>
          </div>
        ))}
      </div>

      {/* Trend */}
      <div className="xl:col-span-8 flex flex-col bg-white border border-gray-200 rounded-xl p-5 min-w-0">
        <div className="flex items-baseline justify-between gap-3 mb-4">
          <h2 className="text-sm font-semibold text-gray-900">Daily revenue</h2>
          <p className="text-xs text-gray-500">
            {trendLabel}
            {trendKey === "last30Days" && preset !== "last30" && " (the trend covers a fixed window)"}
            {" · "}<span className="tabular-nums text-gray-700 font-medium">{formatCurrency(data?.[trendKey]?.total || 0)}</span>
          </p>
        </div>
        <div className="flex-1 min-h-56">
          {loading && !data ? <Skeleton className="h-full w-full" /> : perDay.length ? (
            <DailyRevenueChart data={perDay} />
          ) : (
            <p className="h-full grid place-items-center text-sm text-gray-500">No revenue recorded in this window.</p>
          )}
        </div>
      </div>

      {/* Mix */}
      <div className="xl:col-span-4 bg-white border border-gray-200 rounded-xl p-5 min-w-0">
        <div className="flex items-baseline justify-between gap-3 mb-4">
          <h2 className="text-sm font-semibold text-gray-900">Revenue by procedure</h2>
          <p className="text-xs text-gray-500">Selected period</p>
        </div>
        {loading && !data ? (
          <div className="space-y-4">{Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-7 w-full" />)}</div>
        ) : mixRows.length === 0 ? (
          <p className="py-10 text-center text-sm text-gray-500">No revenue in this period.</p>
        ) : (
          <ul className="space-y-3">
            {mixRows.map((m) => (
              <li key={m.method}>
                <div className="flex items-baseline justify-between gap-3 text-[13px]">
                  <span className="text-gray-700 truncate">{m.method}</span>
                  <span className="tabular-nums text-gray-900 font-medium whitespace-nowrap">
                    {formatCurrency(m.total)}
                    <span className="ml-1.5 text-xs font-normal text-gray-500">{mixSum ? Math.round((m.total / mixSum) * 100) : 0}%</span>
                  </span>
                </div>
                <div className="mt-1.5 h-1.5 rounded-full bg-gray-100 overflow-hidden" aria-hidden>
                  <div className="h-full rounded-full bg-indigo-500" style={{ width: `${(m.total / mixMax) * 100}%` }} />
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
