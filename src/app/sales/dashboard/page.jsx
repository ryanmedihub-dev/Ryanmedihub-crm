"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowDownRight, ArrowUpRight, CalendarPlus, ChevronRight, Users } from "lucide-react";
import Topbar from "@/components/Topbar";
import SalesSidebar from "../../../components/Sidebars/SalesSidebar";
import { PATIENT_STATUS } from "@/lib/patientStatus";
import { buttonClass, ErrorState } from "@/components/ui";

const pct = (a, b) => (b > 0 ? Math.round((a / b) * 100) : 0);
// Date-only visit dates are stored at UTC midnight; a "5:30 am" for those would be invented.
const hasTime = (d) => { const x = new Date(d); return !(x.getUTCHours() === 0 && x.getUTCMinutes() === 0); };
const dayOf = (d) => new Date(d).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", timeZone: "Asia/Kolkata" });
const timeOf = (d) => new Date(d).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });

function Trend({ value }) {
  if (typeof value !== "number" || value === 0) return <span className="text-xs text-gray-400">No change</span>;
  const up = value > 0;
  const Icon = up ? ArrowUpRight : ArrowDownRight;
  return (
    <span className={`inline-flex items-center text-xs font-medium tabular-nums ${up ? "text-emerald-700" : "text-rose-700"}`}>
      <Icon className="w-3 h-3" aria-hidden />
      {up ? "+" : ""}
      {value}%
    </span>
  );
}

// One stage of the period's pipeline: figure, trend, share of the previous stage.
function Stage({ label, value, note, trend, onClick, first }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="group relative min-w-0 text-left px-5 py-4 transition-colors duration-150 hover:bg-gray-50 active:bg-gray-100/70 focus-visible:outline-offset-[-2px]"
    >
      {!first && (
        <ChevronRight className="hidden sm:block absolute -left-2.5 top-1/2 -translate-y-1/2 w-5 h-5 p-0.5 rounded-full bg-white border border-gray-200 text-gray-400" aria-hidden />
      )}
      <span className="flex items-center justify-between gap-2 text-[13px] font-medium text-gray-500">
        {label}
        <ArrowUpRight className="w-3.5 h-3.5 text-gray-300 group-hover:text-gray-600 transition-colors" aria-hidden />
      </span>
      <span className="mt-1 block text-3xl font-semibold tracking-tight text-gray-900 tabular-nums">{value}</span>
      <span className="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-gray-500">
        {trend !== undefined && <Trend value={trend} />}
        {note && <span className="truncate">{note}</span>}
      </span>
    </button>
  );
}

const Bone = ({ className }) => <div className={`bg-gray-100 rounded animate-pulse ${className}`} />;

function Empty({ title, hint }) {
  return (
    <div className="flex flex-col items-center justify-center py-12 px-6 text-center">
      <Users className="w-5 h-5 text-gray-400 mb-2" aria-hidden />
      <p className="text-sm font-medium text-gray-900">{title}</p>
      <p className="text-xs text-gray-500 mt-1">{hint}</p>
    </div>
  );
}

export default function SalesDashboard() {
  const router = useRouter();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const [branch, setBranch] = useState("All");
  const [dateRange, setDateRange] = useState("Today");
  const [customDates, setCustomDates] = useState({ from: "", to: "" });

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [dashboardData, setDashboardData] = useState(null);

  const buildPayload = () => {
    let fromDate = new Date();
    let toDate = new Date();

    if (dateRange === "Today") {
      fromDate.setHours(0, 0, 0, 0);
      toDate.setHours(23, 59, 59, 999);
    } else if (dateRange === "Yesterday") {
      fromDate.setDate(fromDate.getDate() - 1);
      fromDate.setHours(0, 0, 0, 0);
      toDate = new Date(fromDate);
      toDate.setHours(23, 59, 59, 999);
    } else if (dateRange === "Last 7 Days") {
      toDate.setHours(23, 59, 59, 999);
      fromDate = new Date(toDate);
      fromDate.setDate(fromDate.getDate() - 6);
      fromDate.setHours(0, 0, 0, 0);
    } else if (dateRange === "Custom" && customDates.from) {
      fromDate = new Date(customDates.from);
      fromDate.setHours(0, 0, 0, 0);
      toDate = customDates.to ? new Date(customDates.to) : new Date(customDates.from);
      toDate.setHours(23, 59, 59, 999);
    }

    return {
      branch,
      from: fromDate.toISOString(),
      to: toDate.toISOString(),
    };
  };

  const fetchData = async () => {
    setLoading(true);
    try {
      const payload = buildPayload();

      const res = await fetch("/api/sales/dashboard", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        throw new Error(`HTTP error! status: ${res.status}`);
      }

      const responseData = await res.json();

      if (responseData.success) {
        setDashboardData(responseData.data);
        setLoadError(false);
      } else {
        throw new Error(responseData.error || "Failed to fetch data");
      }
    } catch (err) {
      console.error("Error fetching sales dashboard:", err);
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, [branch, dateRange, customDates]); // eslint-disable-line react-hooks/exhaustive-deps

  const formatCurrency = (amount) => {
    return new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency: "INR",
      maximumFractionDigits: 0,
    }).format(amount || 0);
  };

  const handleMetricClick = (metricType) => {
    const payload = buildPayload();
    const params = new URLSearchParams({
      branch,
      dateFrom: payload.from,
      dateTo: payload.to,
    });

    switch (metricType) {
      case "totalLeads":
        router.push(`/sales/patients?${params.toString()}`);
        break;
      case "newPatients":
        params.set("status", "NOT_VISITED");
        router.push(`/sales/patients?${params.toString()}`);
        break;
      case "converted":
        params.set("status", "CONSULTED");
        router.push(`/sales/patients?${params.toString()}`);
        break;
      case "notConverted":
        params.set("status", "NOT_CONVERTED");
        router.push(`/sales/patients?${params.toString()}`);
        break;
      case "revenue":
        router.push(`/sales/revenue?${params.toString()}`);
        break;
      case "agents":
        router.push(`/sales/agents?${params.toString()}`);
        break;
      default:
        break;
    }
  };

  const d = dashboardData || {};
  const first = loading && !dashboardData;
  const appointments = d.totalLeads || 0;
  const visited = d.contacted || 0;
  const converted = d.converted || 0;
  const notVisited = d.newPatients || 0;
  const notConverted = d.notConverted || 0;
  // Busiest agents first: the conversion rate of an agent with two leads says little.
  const agents = [...(d.agentPerformance || [])].sort((a, b) => (b.totalLeads || 0) - (a.totalLeads || 0)).slice(0, 5);
  const upcoming = d.upcomingAppointments || [];

  const bar = [
    { key: "converted", label: "Converted", value: Math.min(converted, appointments), cls: "bg-indigo-600" },
    { key: "visited", label: "Visited, not converted", value: Math.max(visited - converted, 0), cls: "bg-indigo-300" },
    { key: "pending", label: "Not visited yet", value: notVisited, cls: "bg-gray-300" },
  ];

  return (
    <div className="flex min-h-screen bg-gray-50">
      <SalesSidebar sidebarOpen={sidebarOpen} setSidebarOpen={setSidebarOpen} />

      <main className="flex-1 min-w-0 px-4 pt-16 pb-8 sm:px-6 lg:px-8 lg:pt-7">
        <Topbar
          title="Sales"
          subtitle="Appointments, conversions and revenue for the selected period."
          setSidebarOpen={setSidebarOpen}
          timeRange={dateRange}
          setTimeRange={setDateRange}
          branch={branch}
          setBranch={setBranch}
          customDates={customDates}
          setCustomDates={setCustomDates}
          actions={
            <button type="button" onClick={() => router.push("/sales/book-appointment")} className={buttonClass("primary")}>
              <CalendarPlus className="w-4 h-4" aria-hidden />
              Book appointment
            </button>
          }
        />

        {loadError && !loading ? (
          <ErrorState description="The sales figures didn't load." onRetry={fetchData} />
        ) : (
          <div className={`space-y-6 transition-opacity ${loading && dashboardData ? "opacity-60" : ""}`}>
            {/* Pipeline with revenue beside it */}
            <section aria-label="Sales pipeline" className="grid grid-cols-1 xl:grid-cols-4 bg-white border border-gray-200 rounded-xl overflow-hidden">
              <div className="xl:col-span-3 xl:border-r border-gray-200">
                <div className="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-gray-100">
                  {first ? (
                    Array.from({ length: 3 }, (_, i) => (
                      <div key={i} className="px-5 py-4"><Bone className="h-3.5 w-24" /><Bone className="mt-3 h-8 w-16" /></div>
                    ))
                  ) : (
                    <>
                      <Stage first label="Appointments" value={appointments} trend={d.trends?.totalLeads} note="vs previous period" onClick={() => handleMetricClick("totalLeads")} />
                      <Stage label="Visited" value={visited} trend={d.trends?.contacted} note={`${pct(visited, appointments)}% came in`} onClick={() => handleMetricClick("totalLeads")} />
                      <Stage label="Converted" value={converted} trend={d.trends?.converted} note={`${pct(converted, visited)}% of visits paid`} onClick={() => handleMetricClick("converted")} />
                    </>
                  )}
                </div>

                <div className="px-5 pb-4 border-t border-gray-100">
                  <div className="mt-3.5 flex h-2 rounded-full overflow-hidden bg-gray-100" role="img" aria-label={bar.map((b) => `${b.label} ${b.value}`).join(", ")}>
                    {!first && appointments > 0 && bar.map((b) => (
                      <div key={b.key} className={`${b.cls} transition-[width] duration-300`} style={{ width: `${pct(b.value, appointments)}%` }} />
                    ))}
                  </div>
                  <div className="mt-2.5 flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-gray-500">
                    {bar.map((b) => (
                      <span key={b.key} className="flex items-center gap-1.5">
                        <span className={`w-2 h-2 rounded-sm ${b.cls}`} aria-hidden />
                        {b.label}
                        <span className="font-medium text-gray-900 tabular-nums">{first ? "–" : b.value}</span>
                      </span>
                    ))}
                    <span className="flex gap-3 sm:ml-auto">
                      <button type="button" onClick={() => handleMetricClick("newPatients")} className="hover:text-gray-900 underline-offset-2 hover:underline">Not visited list</button>
                      <button type="button" onClick={() => handleMetricClick("notConverted")} className="hover:text-gray-900 underline-offset-2 hover:underline">
                        Not converted <span className="font-medium text-gray-900 tabular-nums">{first ? "–" : notConverted}</span>
                      </button>
                    </span>
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => handleMetricClick("revenue")}
                className="group flex flex-col text-left px-5 py-4 border-t xl:border-t-0 border-gray-200 bg-gray-50/60 transition-colors duration-150 hover:bg-gray-100/60 focus-visible:outline-offset-[-2px]"
              >
                <span className="flex items-center justify-between gap-2 text-[13px] font-medium text-gray-500">
                  Revenue
                  <ArrowUpRight className="w-3.5 h-3.5 text-gray-300 group-hover:text-gray-600 transition-colors" aria-hidden />
                </span>
                {first ? <Bone className="mt-3 h-8 w-32" /> : (
                  <span className="mt-1 block text-3xl font-semibold tracking-tight text-gray-900 tabular-nums whitespace-nowrap">{formatCurrency(d.revenue)}</span>
                )}
                <span className="mt-1 flex items-center gap-2 text-xs text-gray-500">
                  {!first && <Trend value={d.trends?.revenue} />}
                  vs previous period
                </span>
                {!first && converted > 0 && (
                  <span className="mt-auto pt-4 text-xs text-gray-500">
                    <span className="font-medium text-gray-900 tabular-nums">{formatCurrency(d.revenue / converted)}</span> per converted patient
                  </span>
                )}
              </button>
            </section>

            <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
              {/* Agents: busiest first */}
              <section className="xl:col-span-2 self-start bg-white rounded-xl border border-gray-200 overflow-hidden" aria-label="Agents">
                <header className="flex items-center justify-between gap-3 px-5 py-3.5 border-b border-gray-100">
                  <div>
                    <h2 className="text-sm font-semibold text-gray-900">Agents</h2>
                    <p className="text-xs text-gray-500 mt-0.5">
                      Top 5 by leads · <span className="tabular-nums">{d.activeAgents || 0}</span> agents in total
                    </p>
                  </div>
                  <button type="button" onClick={() => handleMetricClick("agents")} className={buttonClass("ghost", "sm")}>
                    All agents <ChevronRight className="w-3.5 h-3.5" aria-hidden />
                  </button>
                </header>

                {first ? (
                  <div className="divide-y divide-gray-100">{Array.from({ length: 5 }, (_, i) => <div key={i} className="px-5 py-3.5"><Bone className="h-4 w-48" /></div>)}</div>
                ) : agents.length ? (
                  <div className="overflow-x-auto">
                    <table className="w-full text-[13px]">
                      <thead>
                        <tr className="border-b border-gray-100 text-xs text-gray-500">
                          <th className="px-5 py-2.5 text-left font-medium">Agent</th>
                          <th className="px-3 py-2.5 text-left font-medium">Branch</th>
                          <th className="px-3 py-2.5 text-right font-medium">Leads</th>
                          <th className="px-3 py-2.5 text-right font-medium">Converted</th>
                          <th className="px-5 py-2.5 text-left font-medium">Conversion</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-100">
                        {agents.map((a, i) => (
                          <tr key={a.email || a.name || i} className="hover:bg-gray-50/80">
                            <td className="px-5 py-2.5 font-medium text-gray-900 whitespace-nowrap">{a.name || "Unnamed"}</td>
                            <td className="px-3 py-2.5 text-gray-600 whitespace-nowrap">{a.branch || "—"}</td>
                            <td className="px-3 py-2.5 text-right tabular-nums font-medium text-gray-900">{a.totalLeads || 0}</td>
                            <td className="px-3 py-2.5 text-right tabular-nums text-gray-600">{a.converted || 0}</td>
                            <td className="px-5 py-2.5">
                              <div className="flex items-center gap-2">
                                <div className="w-20 h-1.5 bg-gray-100 rounded-full overflow-hidden">
                                  <div className="h-full rounded-full bg-indigo-500" style={{ width: `${a.conversionRate || 0}%` }} />
                                </div>
                                <span className="w-9 text-xs font-medium text-gray-700 tabular-nums">{a.conversionRate || 0}%</span>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <Empty title="No agent leads in this period" hint="Agents show here once patients are referred or counselled by them." />
                )}
              </section>

              {/* Upcoming: the next 7 days of bookings, whatever range is picked */}
              <section className="self-start bg-white rounded-xl border border-gray-200 overflow-hidden" aria-label="Upcoming appointments">
                <header className="px-5 py-3.5 border-b border-gray-100">
                  <h2 className="text-sm font-semibold text-gray-900">Upcoming appointments</h2>
                  <p className="text-xs text-gray-500 mt-0.5">Next 7 days, not yet converted</p>
                </header>
                {first ? (
                  <div className="divide-y divide-gray-100">{Array.from({ length: 4 }, (_, i) => <div key={i} className="px-5 py-3.5"><Bone className="h-4 w-40" /></div>)}</div>
                ) : upcoming.length ? (
                  <ul className="divide-y divide-gray-100">
                    {upcoming.map((p) => {
                      const v = p.personal?.visitDate;
                      const st = PATIENT_STATUS[p.ops?.status] || PATIENT_STATUS.NEW;
                      return (
                        <li key={p._id}>
                          <button
                            type="button"
                            onClick={() => router.push(`/sales/patients/${p._id}`)}
                            className="group w-full flex items-center gap-3 px-5 h-14 text-left transition-colors duration-150 hover:bg-gray-50/80 focus-visible:outline-offset-[-2px]"
                          >
                            <span className="w-20 shrink-0 text-xs tabular-nums">
                              <span className="block font-medium text-indigo-700">{v ? dayOf(v) : "—"}</span>
                              {v && hasTime(v) && <span className="block text-gray-500">{timeOf(v)}</span>}
                            </span>
                            <span className="min-w-0 flex-1">
                              <span className="block text-sm font-medium text-gray-900 truncate">{p.personal?.name || "Unnamed"}</span>
                              <span className="block text-xs text-gray-500 truncate">{p.personal?.branch || "—"}</span>
                            </span>
                            {st && <span className={`shrink-0 inline-flex items-center h-5 px-2 rounded-md text-xs font-medium whitespace-nowrap ${st.cls}`}>{st.label}</span>}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                ) : (
                  <Empty title="Nothing booked for the next 7 days" hint="New bookings show here with their date." />
                )}
              </section>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
