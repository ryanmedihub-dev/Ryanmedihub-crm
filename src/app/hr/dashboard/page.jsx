"use client";

import { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import HRSidebar from "@/components/Sidebars/HRSidebar";
import { ArrowUpRight, ChevronRight, ClipboardList, RefreshCw, Users } from "lucide-react";
import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from "recharts";
import { buttonClass, inputClass, ErrorState } from "@/components/ui";

function buildRange(preset, custom = {}) {
  const now = new Date();
  const end = new Date(now); end.setHours(23, 59, 59, 999);
  let start = new Date(now); start.setHours(0, 0, 0, 0);
  if (preset === "yesterday") {
    start.setDate(start.getDate() - 1);
    end.setDate(end.getDate() - 1); end.setHours(23, 59, 59, 999);
  } else if (preset === "last7") {
    start.setDate(start.getDate() - 6);
  } else if (preset === "last30") {
    start.setDate(start.getDate() - 29);
  } else if (preset === "custom" && custom.from && custom.to) {
    const f = new Date(custom.from); f.setHours(0, 0, 0, 0);
    const t = new Date(custom.to);   t.setHours(23, 59, 59, 999);
    return { from: f.toISOString(), to: t.toISOString() };
  }
  return { from: start.toISOString(), to: end.toISOString() };
}

const fmtDay = (d) => new Date(d).toLocaleDateString("en-IN", { day: "2-digit", month: "short" });
const pct = (a, b) => (b > 0 ? Math.round((a / b) * 100) : 0);

// Status hues carry meaning: green selected, red rejected, amber waiting, blue in progress.
const STATUSES = [
  { key: "selected",  label: "Selected",            dot: "bg-emerald-600", badge: "bg-emerald-50 text-emerald-700" },
  { key: "scheduled", label: "Interview scheduled", dot: "bg-indigo-500",  badge: "bg-indigo-50 text-indigo-700" },
  { key: "applied",   label: "Applied",             dot: "bg-indigo-200",  badge: "bg-gray-100 text-gray-700" },
  { key: "onHold",    label: "On hold",             dot: "bg-amber-500",   badge: "bg-amber-50 text-amber-700" },
  { key: "rejected",  label: "Rejected",            dot: "bg-rose-500",    badge: "bg-rose-50 text-rose-700" },
];
const BADGE = {
  Selected: STATUSES[0].badge,
  "Interview Scheduled": STATUSES[1].badge,
  Applied: STATUSES[2].badge,
  "On Hold": STATUSES[3].badge,
  Rejected: STATUSES[4].badge,
};

const PRESETS = [
  { key: "today",     label: "Today" },
  { key: "yesterday", label: "Yesterday" },
  { key: "last7",     label: "Last 7 days" },
  { key: "last30",    label: "Last 30 days" },
  { key: "custom",    label: "Custom" },
];

function Cell({ label, value, note, href }) {
  const body = (
    <>
      <span className="flex items-center justify-between gap-2 text-[13px] font-medium text-gray-500">
        {label}
        {href && <ArrowUpRight className="w-3.5 h-3.5 text-gray-300 group-hover:text-gray-600 transition-colors" aria-hidden />}
      </span>
      <span className="mt-1 block text-3xl font-semibold tracking-tight text-gray-900 tabular-nums">{value}</span>
      {note && <span className="mt-1 block text-xs text-gray-500 truncate">{note}</span>}
    </>
  );
  const cls = "group block min-w-0 px-5 py-4";
  return href ? (
    <Link href={href} className={`${cls} transition-colors duration-150 hover:bg-gray-50 focus-visible:outline-offset-[-2px]`}>{body}</Link>
  ) : (
    <div className={cls}>{body}</div>
  );
}

function Panel({ title, sub, action, children, className = "" }) {
  return (
    <section className={`bg-white rounded-xl border border-gray-200 overflow-hidden ${className}`} aria-label={title}>
      <header className="flex items-center justify-between gap-3 px-5 py-3.5 border-b border-gray-100">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-gray-900">{title}</h2>
          {sub && <p className="text-xs text-gray-500 mt-0.5">{sub}</p>}
        </div>
        {action}
      </header>
      {children}
    </section>
  );
}

const Empty = ({ children }) => <div className="flex items-center justify-center h-50 px-6 text-sm text-gray-500 text-center">{children}</div>;
const Bone = ({ className }) => <div className={`bg-gray-100 rounded animate-pulse ${className}`} />;

export default function HRDashboard() {
  const [preset, setPreset]   = useState("last30");
  const [custom, setCustom]   = useState({ from: "", to: "" });
  const [data, setData]       = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const range = buildRange(preset, custom);
      const res   = await fetch("/api/hr/dashboard", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(range),
      });
      const json = await res.json();
      if (!json.success) throw new Error(json.message || "Failed to load");
      setData(json);
      setLoadError(false);
    } catch (err) {
      console.error(err);
      setLoadError(true);
    } finally { setLoading(false); }
  }, [preset, custom]);

  useEffect(() => {
    if (preset === "custom" && (!custom.from || !custom.to)) return;
    fetchData();
  }, [fetchData, preset, custom]);

  const total = data?.total ?? 0;
  const first = loading && !data;
  const presetLabel = PRESETS.find((p) => p.key === preset)?.label;
  const hasTrend = (data?.perDay || []).some((d) => d.visited > 0 || d.applied > 0);
  const positions = (data?.positions || []).slice(0, 8);
  const topPosition = positions[0]?.count || 0;

  return (
    <div className="flex min-h-screen bg-gray-50">
      <HRSidebar />
      <main className="flex-1 min-w-0 px-4 pt-16 pb-8 sm:px-6 lg:px-8 lg:pt-7">

        <header className="pb-6 flex flex-col lg:flex-row lg:items-end lg:justify-between gap-4">
          <div className="min-w-0">
            <h1 className="text-xl font-semibold tracking-tight text-gray-900">Recruitment</h1>
            <p className="mt-1 text-sm text-gray-500">Candidates added in the selected period, by source and status.</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div role="radiogroup" aria-label="Period" className="inline-flex flex-wrap gap-0.5 p-0.5 rounded-lg bg-gray-100">
              {PRESETS.map(({ key, label }) => (
                <button key={key} type="button" role="radio" aria-checked={preset === key} onClick={() => setPreset(key)}
                  className={`h-7 px-2.5 rounded-md text-[13px] font-medium transition-colors duration-150 ${
                    preset === key ? "bg-white text-gray-900 shadow-xs" : "text-gray-600 hover:text-gray-900"
                  }`}>
                  {label}
                </button>
              ))}
            </div>
            {preset === "custom" && (
              <div className="flex items-center gap-1.5">
                <input type="date" aria-label="From" value={custom.from} max={custom.to || undefined}
                  onChange={(e) => setCustom((c) => ({ ...c, from: e.target.value }))} className={inputClass(false, "w-36")} />
                <span className="text-gray-400 text-sm" aria-hidden>–</span>
                <input type="date" aria-label="To" value={custom.to} min={custom.from || undefined}
                  onChange={(e) => setCustom((c) => ({ ...c, to: e.target.value }))} className={inputClass(false, "w-36")} />
              </div>
            )}
            <button type="button" onClick={fetchData} disabled={loading} aria-label="Refresh" title="Refresh" className={buttonClass("secondary", "icon")}>
              <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} aria-hidden />
            </button>
            <Link href="/hr/candidates" className={buttonClass("primary")}>
              <ClipboardList className="w-4 h-4" aria-hidden />
              Candidates
            </Link>
          </div>
        </header>

        {loadError && !loading ? (
          <ErrorState description="The recruitment figures didn't load." onRetry={fetchData} />
        ) : (
          <div className={`space-y-6 transition-opacity ${loading && data ? "opacity-60" : ""}`}>

            {/* Overview: volume and source on top, status mix underneath, selection rate beside */}
            <section aria-label="Candidate overview" className="grid grid-cols-1 xl:grid-cols-4 bg-white border border-gray-200 rounded-xl overflow-hidden">
              <div className="xl:col-span-3 xl:border-r border-gray-200">
                <div className="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-gray-100">
                  {first ? (
                    Array.from({ length: 3 }, (_, i) => (
                      <div key={i} className="px-5 py-4"><Bone className="h-3.5 w-24" /><Bone className="mt-3 h-8 w-16" /></div>
                    ))
                  ) : (
                    <>
                      <Cell label="Candidates" value={total} note={presetLabel} href="/hr/candidates" />
                      <Cell label="Visited (QR)" value={data?.visitedCount ?? 0} note={`${pct(data?.visitedCount, total)}% walked in`} href="/hr/visited" />
                      <Cell label="Applied online" value={data?.appliedCount ?? 0} note={`${pct(data?.appliedCount, total)}% via the link`} href="/hr/applied" />
                    </>
                  )}
                </div>

                <div className="px-5 pb-4 border-t border-gray-100">
                  <div className="mt-3.5 flex h-2 rounded-full overflow-hidden bg-gray-100" role="img"
                    aria-label={STATUSES.map((s) => `${s.label} ${data?.[s.key] ?? 0}`).join(", ")}>
                    {!first && total > 0 && STATUSES.map((s) => (
                      <div key={s.key} className={`${s.dot} transition-[width] duration-300`} style={{ width: `${pct(data?.[s.key], total)}%` }} />
                    ))}
                  </div>
                  <ul className="mt-2.5 flex flex-wrap gap-x-5 gap-y-1 text-xs text-gray-500">
                    {STATUSES.map((s) => (
                      <li key={s.key} className="flex items-center gap-1.5">
                        <span className={`w-2 h-2 rounded-sm ${s.dot}`} aria-hidden />
                        {s.label}
                        <span className="font-medium text-gray-900 tabular-nums">{first ? "–" : data?.[s.key] ?? 0}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>

              <Link href="/hr/selected" className="group flex flex-col px-5 py-4 border-t xl:border-t-0 border-gray-200 bg-gray-50/60 transition-colors duration-150 hover:bg-gray-100/60 focus-visible:outline-offset-[-2px]">
                <span className="flex items-center justify-between gap-2 text-[13px] font-medium text-gray-500">
                  Selection rate
                  <ArrowUpRight className="w-3.5 h-3.5 text-gray-300 group-hover:text-gray-600 transition-colors" aria-hidden />
                </span>
                {first ? <Bone className="mt-3 h-8 w-20" /> : (
                  <span className="mt-1 block text-3xl font-semibold tracking-tight text-gray-900 tabular-nums">{pct(data?.selected, total)}%</span>
                )}
                <span className="mt-1 text-xs text-gray-500">
                  <span className="font-medium text-gray-900 tabular-nums">{data?.selected ?? 0}</span> selected of {total}
                </span>
                <span className="mt-auto pt-4 text-xs text-gray-500">
                  <span className="font-medium text-gray-900 tabular-nums">{data?.scheduled ?? 0}</span> interviews still scheduled
                </span>
              </Link>
            </section>

            <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
              <Panel title="Daily intake" sub="New candidates per day, by source" className="xl:col-span-2">
                <div className="px-3 pt-4 pb-2">
                  {first ? <Bone className="h-50 mx-2" /> : hasTrend ? (
                    <ResponsiveContainer width="100%" height={200}>
                      <AreaChart data={data.perDay} margin={{ top: 5, right: 10, left: -20, bottom: 0 }}>
                        <CartesianGrid strokeDasharray="3 3" vertical={false} />
                        <XAxis dataKey="date" tickFormatter={fmtDay} tick={{ fontSize: 11 }} minTickGap={16} />
                        <YAxis tick={{ fontSize: 11 }} allowDecimals={false} />
                        <Tooltip labelFormatter={fmtDay} />
                        <Legend wrapperStyle={{ fontSize: 12 }} />
                        <Area type="monotone" dataKey="visited" name="Visited (QR)" stroke="var(--chart-out)" strokeWidth={2} fill="var(--chart-out)" fillOpacity={0.08} dot={false} />
                        <Area type="monotone" dataKey="applied" name="Applied online" stroke="var(--chart-in)" strokeWidth={2} fill="var(--chart-in)" fillOpacity={0.08} dot={false} />
                      </AreaChart>
                    </ResponsiveContainer>
                  ) : <Empty>No candidates were added in this period.</Empty>}
                </div>
              </Panel>

              <Panel title="Positions" sub="Most applied-for roles">
                {first ? (
                  <div className="p-5 space-y-4">{Array.from({ length: 5 }, (_, i) => <Bone key={i} className="h-4" />)}</div>
                ) : positions.length ? (
                  <ul className="p-5 space-y-3">
                    {positions.map((p) => (
                      <li key={p._id || "none"}>
                        <div className="flex items-baseline justify-between gap-3 text-[13px]">
                          <span className="truncate text-gray-700">{p._id || "Not specified"}</span>
                          <span className="font-medium text-gray-900 tabular-nums">{p.count}</span>
                        </div>
                        <div className="mt-1 h-1.5 rounded-full bg-gray-100 overflow-hidden">
                          <div className="h-full rounded-full bg-indigo-500" style={{ width: `${pct(p.count, topPosition)}%` }} />
                        </div>
                      </li>
                    ))}
                  </ul>
                ) : <Empty>No positions recorded in this period.</Empty>}
              </Panel>
            </div>

            <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
              <Panel
                title="Recent candidates"
                sub="Latest added in this period"
                action={<Link href="/hr/candidates" className={buttonClass("ghost", "sm")}>All <ChevronRight className="w-3.5 h-3.5" aria-hidden /></Link>}
                className="self-start"
              >
                {first ? (
                  <div className="divide-y divide-gray-100">{Array.from({ length: 4 }, (_, i) => <div key={i} className="px-5 py-3.5"><Bone className="h-4 w-40" /></div>)}</div>
                ) : data?.recentCandidates?.length ? (
                  <ul className="divide-y divide-gray-100">
                    {data.recentCandidates.map((c) => (
                      <li key={c._id} className="flex items-center gap-3 px-5 h-14">
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-medium text-gray-900 truncate">{c.name || "Unnamed"}</p>
                          <p className="text-xs text-gray-500 truncate">
                            {c.position || "No position"} · {c.createdAt ? fmtDay(c.createdAt) : "—"}
                          </p>
                        </div>
                        <span className={`shrink-0 inline-flex items-center h-5 px-2 rounded-md text-xs font-medium whitespace-nowrap ${BADGE[c.status] || "bg-gray-100 text-gray-700"}`}>
                          {c.status || "Unknown"}
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <div className="flex flex-col items-center justify-center py-12 px-6 text-center">
                    <Users className="w-5 h-5 text-gray-400 mb-2" aria-hidden />
                    <p className="text-sm font-medium text-gray-900">No candidates in this period</p>
                    <p className="text-xs text-gray-500 mt-1">New applications and QR walk-ins show here.</p>
                  </div>
                )}
              </Panel>

              <Panel title="By recruiter" sub="Candidates assigned to each HR in this period" className="xl:col-span-2 self-start">
                {first ? (
                  <div className="p-5 space-y-3">{Array.from({ length: 3 }, (_, i) => <Bone key={i} className="h-5" />)}</div>
                ) : data?.byHr?.length ? (
                  <div className="overflow-x-auto">
                    <table className="w-full text-[13px]">
                      <thead>
                        <tr className="border-b border-gray-100 text-xs text-gray-500">
                          <th className="px-5 py-2.5 text-left font-medium">Recruiter</th>
                          {["Total", "Scheduled", "Selected", "Rejected", "On hold"].map((h) => (
                            <th key={h} className="px-3 py-2.5 text-right font-medium">{h}</th>
                          ))}
                          <th className="px-5 py-2.5 text-left font-medium">Selection rate</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-100">
                        {data.byHr.map((hr) => {
                          const conv = pct(hr.selected, hr.total);
                          return (
                            <tr key={hr._id || "unassigned"} className="hover:bg-gray-50/80">
                              <td className="px-5 py-2.5 font-medium text-gray-900 whitespace-nowrap">{hr._id || "Unassigned"}</td>
                              {[hr.total, hr.scheduled, hr.selected, hr.rejected, hr.onHold].map((v, i) => (
                                <td key={i} className={`px-3 py-2.5 text-right tabular-nums ${i === 0 ? "font-medium text-gray-900" : "text-gray-600"}`}>{v ?? 0}</td>
                              ))}
                              <td className="px-5 py-2.5">
                                <div className="flex items-center gap-2">
                                  <div className="w-20 h-1.5 bg-gray-100 rounded-full overflow-hidden">
                                    <div className="h-full rounded-full bg-indigo-500" style={{ width: `${conv}%` }} />
                                  </div>
                                  <span className="w-9 text-xs font-medium text-gray-700 tabular-nums">{conv}%</span>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                ) : <Empty>No candidates were assigned to a recruiter in this period.</Empty>}
              </Panel>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
