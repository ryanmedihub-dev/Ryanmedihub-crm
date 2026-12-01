"use client";

import { useEffect, useState, useCallback } from "react";
import { PATIENT_STATUS } from "@/lib/patientStatus";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { maskPhone } from "@/utils/phoneUtils";
import { ArrowDownRight, ArrowUpRight, ChevronRight, ClipboardList, Clock, UserPlus, Users } from "lucide-react";
import ReceptionSidebar from "@/components/Sidebars/ReceptionSidebar";
import Topbar from "@/components/Topbar";
import { useToast } from "@/components/Toast";
import { buttonClass, ErrorState } from "@/components/ui";

const fmt = (n) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(n || 0);

const STATUS_META = Object.fromEntries(Object.entries(PATIENT_STATUS).map(([k, v]) => [k, { label: v.label, color: v.cls }]));

// Date-only visit dates are stored at UTC midnight; showing "5:30 am" for those would be invented.
const hasTime = (d) => {
  const x = new Date(d);
  return !(x.getUTCHours() === 0 && x.getUTCMinutes() === 0);
};
const timeOf = (d) => new Date(d).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });
const dayOf = (d) => new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" });
const pct = (a, b) => (b > 0 ? Math.round((a / b) * 100) : 0);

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

// One stage of the day's pipeline: the figure, its trend, and how much of the previous stage made it.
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
        <Trend value={trend} />
        {note && <span className="truncate">{note}</span>}
      </span>
    </button>
  );
}

function Rows({ n = 5 }) {
  return (
    <div className="divide-y divide-gray-100">
      {Array.from({ length: n }, (_, i) => (
        <div key={i} className="flex items-center gap-3 px-5 h-14">
          <div className="h-3.5 w-12 bg-gray-100 rounded animate-pulse" />
          <div className="h-3.5 w-40 bg-gray-100 rounded animate-pulse" />
          <div className="ml-auto h-5 w-20 bg-gray-100 rounded animate-pulse" />
        </div>
      ))}
    </div>
  );
}

function Empty({ title, hint }) {
  return (
    <div className="flex flex-col items-center justify-center py-12 px-6 text-center">
      <Users className="w-5 h-5 text-gray-400 mb-2" aria-hidden />
      <p className="text-sm font-medium text-gray-900">{title}</p>
      <p className="text-xs text-gray-500 mt-1">{hint}</p>
    </div>
  );
}

export default function ReceptionDashboard() {
  const router = useRouter();
  const toast = useToast();
  const { data: session } = useSession();
  const userRole = session?.user?.role || "";
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const [timeRange, setTimeRange] = useState("Today");
  const [customDates, setCustomDates] = useState({ from: "", to: "" });
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState(false);

  const [data, setData] = useState({
    todayAppointments: 0,
    todayVisits: 0,
    pendingAppointments: 0,
    todayRevenue: 0,
    recentPatients: [],
    trends: { appointments: 0, visits: 0, revenue: 0 },
  });

  const buildPayload = useCallback(() => {
    let from = new Date();
    let to = new Date();

    if (timeRange === "Today") {
      from.setHours(0, 0, 0, 0);
      to.setHours(23, 59, 59, 999);
    } else if (timeRange === "Yesterday") {
      from.setDate(from.getDate() - 1);
      from.setHours(0, 0, 0, 0);
      to = new Date(from);
      to.setHours(23, 59, 59, 999);
    } else if (timeRange === "Last 7 Days") {
      to.setHours(23, 59, 59, 999);
      from = new Date(to);
      from.setDate(from.getDate() - 6);
      from.setHours(0, 0, 0, 0);
    } else if (timeRange === "Custom" && customDates.from) {
      from = new Date(customDates.from);
      from.setHours(0, 0, 0, 0);
      to = customDates.to ? new Date(customDates.to) : new Date(customDates.from);
      to.setHours(23, 59, 59, 999);
    }

    return { from: from.toISOString(), to: to.toISOString() };
  }, [timeRange, customDates]);

  const fetchData = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);

    try {
      const payload = buildPayload();
      const res = await fetch("/api/reception/dashboard", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        credentials: "include",
      });

      if (!res.ok) throw new Error("Failed to fetch dashboard data");

      const json = await res.json();
      if (json.success) {
        setData(json.data);
        setLoadError(false);
      } else {
        throw new Error(json.error || "Failed to fetch data");
      }
    } catch (err) {
      console.error("Reception dashboard error:", err);
      toast.error("Failed to load dashboard data");
      setLoadError(true);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [buildPayload, toast]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const navTo = useCallback((path) => {
    const { from, to } = buildPayload();
    const params = new URLSearchParams({ dateFrom: from, dateTo: to });
    router.push(`${path}?${params.toString()}`);
  }, [buildPayload, router]);

  const { todayAppointments, todayVisits, pendingAppointments, convertedPatients = 0, todayRevenue, trends, recentPatients, upcomingAppointments = [] } = data;
  const branch = session?.user?.branch;
  const today = new Date().toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", timeZone: "Asia/Kolkata" });

  // Share of the period's appointments: paid, visited but not paid, not in yet.
  const bar = [
    { key: "converted", label: "Converted", value: Math.min(convertedPatients, todayAppointments), cls: "bg-indigo-600" },
    { key: "visited", label: "Visited, not paid", value: Math.max(todayVisits - convertedPatients, 0), cls: "bg-indigo-300" },
    { key: "pending", label: "Not visited yet", value: pendingAppointments, cls: "bg-gray-300" },
  ];

  return (
    <div className="flex min-h-screen bg-gray-50">
      <ReceptionSidebar sidebarOpen={sidebarOpen} setSidebarOpen={setSidebarOpen} />

      <main className="flex-1 min-w-0 px-4 pt-16 pb-8 sm:px-6 lg:px-8 lg:pt-7">
        <Topbar
          title="Front desk"
          subtitle={`${today}${branch && branch !== "All" ? ` · ${branch}` : ""}`}
          setSidebarOpen={setSidebarOpen}
          timeRange={timeRange}
          setTimeRange={setTimeRange}
          customDates={customDates}
          setCustomDates={setCustomDates}
          actions={
            <>
              <button type="button" onClick={() => router.push("/reception/book-consult")} className={buttonClass("secondary")}>
                <ClipboardList className="w-4 h-4" aria-hidden />
                Consult form
              </button>
              <button type="button" onClick={() => router.push("/reception/add-patient")} className={buttonClass("primary")}>
                <UserPlus className="w-4 h-4" aria-hidden />
                Add patient
              </button>
            </>
          }
        />

        {loadError && !loading ? (
          <ErrorState description="The dashboard figures didn't load." onRetry={() => fetchData()} />
        ) : (
          <>
            {/* The period as a pipeline, with the money beside it */}
            <section aria-label="Patient pipeline" className={`grid grid-cols-1 xl:grid-cols-4 bg-white border border-gray-200 rounded-xl overflow-hidden transition-opacity ${refreshing ? "opacity-60" : ""}`}>
              <div className="xl:col-span-3 xl:border-r border-gray-200">
                <div className="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-gray-100">
                  {loading ? (
                    Array.from({ length: 3 }, (_, i) => (
                      <div key={i} className="px-5 py-4">
                        <div className="h-3.5 w-24 bg-gray-100 rounded animate-pulse" />
                        <div className="mt-3 h-8 w-16 bg-gray-100 rounded animate-pulse" />
                      </div>
                    ))
                  ) : (
                    <>
                      <Stage first label="Appointments" value={todayAppointments} trend={trends?.appointments} note="vs previous period" onClick={() => navTo("/reception/patients")} />
                      <Stage label="Visited" value={todayVisits} trend={trends?.visits} note={`${pct(todayVisits, todayAppointments)}% came in`} onClick={() => navTo("/reception/patients")} />
                      <Stage label="Converted" value={convertedPatients} trend={trends?.converted} note={`${pct(convertedPatients, todayVisits)}% of visits paid`} onClick={() => router.push("/reception/transactions")} />
                    </>
                  )}
                </div>

                <div className="px-5 pb-4 border-t border-gray-100">
                  <div className="mt-3.5 flex h-2 rounded-full overflow-hidden bg-gray-100" role="img" aria-label={bar.map((b) => `${b.label} ${b.value}`).join(", ")}>
                    {!loading && todayAppointments > 0 && bar.map((b) => (
                      <div key={b.key} className={`${b.cls} transition-[width] duration-300`} style={{ width: `${pct(b.value, todayAppointments)}%` }} />
                    ))}
                  </div>
                  <ul className="mt-2.5 flex flex-wrap gap-x-5 gap-y-1 text-xs text-gray-500">
                    {bar.map((b) => (
                      <li key={b.key} className="flex items-center gap-1.5">
                        <span className={`w-2 h-2 rounded-sm ${b.cls}`} aria-hidden />
                        {b.label}
                        <span className="font-medium text-gray-900 tabular-nums">{loading ? "–" : b.value}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>

              <button
                type="button"
                onClick={() => router.push("/reception/transactions")}
                className="group flex flex-col text-left px-5 py-4 border-t xl:border-t-0 border-gray-200 bg-gray-50/60 transition-colors duration-150 hover:bg-gray-100/60 focus-visible:outline-offset-[-2px]"
              >
                <span className="flex items-center justify-between gap-2 text-[13px] font-medium text-gray-500">
                  Revenue collected
                  <ArrowUpRight className="w-3.5 h-3.5 text-gray-300 group-hover:text-gray-600 transition-colors" aria-hidden />
                </span>
                {loading ? (
                  <span className="mt-3 block h-8 w-32 bg-gray-100 rounded animate-pulse" />
                ) : (
                  <span className="mt-1 block text-3xl font-semibold tracking-tight text-gray-900 tabular-nums whitespace-nowrap">{fmt(todayRevenue)}</span>
                )}
                <span className="mt-1 flex items-center gap-2 text-xs text-gray-500">
                  {!loading && <Trend value={trends?.revenue} />}
                  vs previous period
                </span>
                {!loading && convertedPatients > 0 && (
                  <span className="mt-auto pt-4 text-xs text-gray-500">
                    <span className="font-medium text-gray-900 tabular-nums">{fmt(todayRevenue / convertedPatients)}</span> per converted patient
                  </span>
                )}
              </button>
            </section>

            <div className="mt-6 grid grid-cols-1 xl:grid-cols-3 gap-6">
              {/* Recently visited: the list the desk acts on */}
              <section className="xl:col-span-2 self-start bg-white rounded-xl border border-gray-200 overflow-hidden" aria-label="Recently visited">
                <header className="flex items-center justify-between gap-3 px-5 py-3.5 border-b border-gray-100">
                  <div>
                    <h2 className="text-sm font-semibold text-gray-900">Recently visited</h2>
                    <p className="text-xs text-gray-500 mt-0.5">Latest patients seen by a counsellor in this period</p>
                  </div>
                  <button type="button" onClick={() => navTo("/reception/patients")} className={buttonClass("ghost", "sm")}>
                    All patients <ChevronRight className="w-3.5 h-3.5" aria-hidden />
                  </button>
                </header>

                {loading ? (
                  <Rows n={6} />
                ) : recentPatients.length > 0 ? (
                  <ul className="divide-y divide-gray-100">
                    {recentPatients.map((p) => {
                      const meta = STATUS_META[p.ops?.status] || STATUS_META.NEW;
                      const v = p.personal?.visitDate;
                      return (
                        <li key={p._id}>
                          <button
                            type="button"
                            onClick={() => router.push(`/reception/patients/${p._id}`)}
                            className="group w-full grid grid-cols-[3.5rem_minmax(0,1fr)_auto] sm:grid-cols-[3.5rem_minmax(0,1fr)_10rem_auto] items-center gap-3 px-5 h-14 text-left transition-colors duration-150 hover:bg-gray-50/80 active:bg-gray-100/70 focus-visible:outline-offset-[-2px]"
                          >
                            <span className="text-xs text-gray-500 tabular-nums">{v ? (hasTime(v) ? timeOf(v) : dayOf(v)) : "—"}</span>
                            <span className="min-w-0">
                              <span className="block text-sm font-medium text-gray-900 truncate">{p.personal?.name || "Unnamed"}</span>
                              <span className="block text-xs text-gray-500 tabular-nums truncate">{maskPhone(p.personal?.phone, userRole) || "—"}</span>
                            </span>
                            <span className="hidden sm:block min-w-0 text-xs text-gray-500 truncate" title="Counsellor">{p.counselling?.counsellor}</span>
                            <span className="flex items-center gap-2">
                              <span className={`inline-flex items-center h-5 px-2 rounded-md text-xs font-medium whitespace-nowrap ${meta.color}`}>{meta.label}</span>
                              <ChevronRight className="w-4 h-4 text-gray-300 group-hover:text-gray-500 transition-colors" aria-hidden />
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                ) : (
                  <Empty title="No visits in this period" hint="Patients appear here once a counsellor sees them." />
                )}
              </section>

              {/* Today's remaining bookings, whatever range is picked */}
              <section className="self-start bg-white rounded-xl border border-gray-200 overflow-hidden" aria-label="Still to arrive today">
                <header className="flex items-center justify-between gap-3 px-5 py-3.5 border-b border-gray-100">
                  <div>
                    <h2 className="text-sm font-semibold text-gray-900">Still to arrive today</h2>
                    <p className="text-xs text-gray-500 mt-0.5">Booked for later today</p>
                  </div>
                  <Clock className="w-4 h-4 text-gray-400" aria-hidden />
                </header>

                {loading ? (
                  <Rows n={3} />
                ) : upcomingAppointments.length > 0 ? (
                  <ul className="divide-y divide-gray-100">
                    {upcomingAppointments.map((p) => (
                      <li key={p._id}>
                        <button
                          type="button"
                          onClick={() => router.push(`/reception/patients/${p._id}`)}
                          className="w-full flex items-center gap-3 px-5 h-12 text-left transition-colors duration-150 hover:bg-gray-50/80 focus-visible:outline-offset-[-2px]"
                        >
                          <span className="w-16 shrink-0 text-xs font-medium text-indigo-700 tabular-nums">{timeOf(p.personal?.visitDate)}</span>
                          <span className="min-w-0 flex-1 text-sm text-gray-900 truncate">{p.personal?.name || "Unnamed"}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <Empty title="No one else booked for today" hint="Later appointments show here with their time." />
                )}

                <button
                  type="button"
                  onClick={() => navTo("/reception/not-visited")}
                  className="group w-full flex items-center justify-between gap-3 px-5 py-3 border-t border-gray-100 text-left text-sm transition-colors duration-150 hover:bg-gray-50"
                >
                  <span className="text-gray-600">
                    <span className="font-semibold text-gray-900 tabular-nums">{loading ? "–" : pendingAppointments}</span> not visited in this period
                  </span>
                  <ChevronRight className="w-4 h-4 text-gray-300 group-hover:text-gray-500 transition-colors" aria-hidden />
                </button>
              </section>
            </div>
          </>
        )}
      </main>
    </div>
  );
}
