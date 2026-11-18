"use client";

import { useEffect, useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { maskPhone } from "@/utils/phoneUtils";
import {
  Calendar,
  UserPlus,
  Users,
  IndianRupee,
  Clock,
  Phone,
  UserCheck,
  AlertCircle,
  ClipboardList,
  ChevronRight,
  BadgeCheck,
} from "lucide-react";
import ReceptionSidebar from "@/components/Sidebars/ReceptionSidebar";
import Topbar from "@/components/Topbar";
import { useToast } from "@/components/Toast";
import StatCard from "@/components/dashboard/StatCard";
import { buttonClass } from "@/components/ui";

const fmt = (n) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(n || 0);

const STATUS_META = {
  NEW: { label: "New", color: "bg-blue-100 text-blue-700" },
  NOT_VISITED: { label: "Not Visited", color: "bg-amber-100 text-amber-700" },
  NOT_CONVERTED: { label: "Not Converted", color: "bg-orange-100 text-orange-700" },
  CONSULTED: { label: "Consulted", color: "bg-green-100 text-green-700" },
  SURGERY_BOOKED: { label: "Surgery Booked", color: "bg-purple-100 text-purple-700" },
  CLOSED: { label: "Closed", color: "bg-gray-100 text-gray-600" },
};

function FunnelBar({ label, value, max, muted }) {
  const pct = max > 0 ? Math.round((value / max) * 100) : 0;
  return (
    <div>
      <div className="flex justify-between items-baseline mb-1.5">
        <span className="text-[13px] text-gray-600">{label}</span>
        <span className="text-[13px] font-medium text-gray-900 tabular-nums">{value}</span>
      </div>
      <div className="h-1.5 bg-gray-100 rounded-full overflow-hidden">
        <div className={`h-full rounded-full ${muted ? "bg-gray-300" : "bg-indigo-500"} transition-[width] duration-300`} style={{ width: `${pct}%` }} />
      </div>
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
      } else {
        throw new Error(json.error || "Failed to fetch data");
      }
    } catch (err) {
      console.error("Reception dashboard error:", err);
      toast.error("Failed to load dashboard data");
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

  const { todayAppointments, todayVisits, pendingAppointments, convertedPatients, todayRevenue, trends, recentPatients } = data;
  const conversionRate = todayAppointments > 0 ? Math.round((todayVisits / todayAppointments) * 100) : 0;

  return (
    <div className="flex min-h-screen bg-gray-50">
      <ReceptionSidebar sidebarOpen={sidebarOpen} setSidebarOpen={setSidebarOpen} />

      <main className="flex-1 min-w-0 px-4 pt-16 pb-8 sm:px-6 lg:px-8 lg:pt-7">
        <Topbar
          title="Reception"
          subtitle="Today's front desk at a glance. Select a figure to open its list."
          setSidebarOpen={setSidebarOpen}
          timeRange={timeRange}
          setTimeRange={setTimeRange}
          customDates={customDates}
          setCustomDates={setCustomDates}
          actions={
            <button type="button" onClick={() => router.push("/reception/add-patient")} className={buttonClass("primary")}>
              <UserPlus className="w-4 h-4" aria-hidden />
              Add patient
            </button>
          }
        />

        {/* KPI strip: one surface, hairline dividers */}
        <div className={`stagger grid grid-cols-2 lg:grid-cols-5 gap-px bg-gray-100 border border-gray-200 rounded-xl overflow-hidden [&>*]:rounded-none [&>*]:border-0 [&>*:last-child]:col-span-2 lg:[&>*:last-child]:col-span-1 ${refreshing ? "opacity-60" : ""}`}>
          {loading ? (
            Array.from({ length: 5 }, (_, i) => (
              <div key={i} className="bg-white px-5 py-4">
                <div className="h-3.5 w-24 bg-gray-100 rounded animate-pulse" />
                <div className="mt-3 h-7 w-16 bg-gray-100 rounded animate-pulse" />
              </div>
            ))
          ) : (
            <>
              <StatCard title="Appointments" value={todayAppointments} trend={trends?.appointments} subtitle="vs previous period" onClick={() => navTo("/reception/patients")} />
              <StatCard title="Visited" value={todayVisits} trend={trends?.visits} subtitle={`${conversionRate}% of appointments`} onClick={() => navTo("/reception/patients")} />
              <StatCard title="Not visited yet" value={pendingAppointments} subtitle="Awaiting consultation" onClick={() => navTo("/reception/not-visited")} />
              <StatCard title="Converted" value={convertedPatients ?? 0} trend={trends?.converted} subtitle="Paid at least once" onClick={() => router.push("/reception/transactions")} />
              <StatCard title="Revenue collected" value={fmt(todayRevenue)} trend={trends?.revenue} subtitle="vs previous period" onClick={() => router.push("/reception/transactions")} />
            </>
          )}
        </div>

        <div className="mt-6 grid grid-cols-1 xl:grid-cols-3 gap-6">
          {/* Recent patients: the list the desk acts on */}
          <section className="xl:col-span-2 bg-white rounded-xl border border-gray-200 overflow-hidden" aria-label="Recent patients">
            <header className="flex items-center justify-between gap-3 px-5 py-3.5 border-b border-gray-100">
              <div>
                <h2 className="text-[15px] font-semibold text-gray-900">Recent patients</h2>
                <p className="text-xs text-gray-500 mt-0.5">Last visited in this period</p>
              </div>
              <button type="button" onClick={() => navTo("/reception/patients")} className={buttonClass("ghost", "sm")}>
                View all <ChevronRight className="w-3.5 h-3.5" aria-hidden />
              </button>
            </header>

            {loading ? (
              <div className="divide-y divide-gray-100">
                {Array.from({ length: 5 }, (_, i) => (
                  <div key={i} className="flex items-center gap-3 px-5 h-14">
                    <div className="w-8 h-8 rounded-full bg-gray-100 animate-pulse" />
                    <div className="h-3.5 w-40 bg-gray-100 rounded animate-pulse" />
                    <div className="ml-auto h-5 w-20 bg-gray-100 rounded animate-pulse" />
                  </div>
                ))}
              </div>
            ) : recentPatients.length > 0 ? (
              <ul className="divide-y divide-gray-100">
                {recentPatients.map((patient) => {
                  const meta = STATUS_META[patient.ops?.status] || STATUS_META.NEW;
                  const initials = (patient.personal?.name || "?").slice(0, 2).toUpperCase();
                  return (
                    <li key={patient._id}>
                      <button
                        type="button"
                        onClick={() => router.push(`/reception/patients/${patient._id}`)}
                        className="group w-full flex items-center gap-3 px-5 h-14 text-left transition-colors duration-150 hover:bg-gray-50/80 active:bg-gray-100/70 focus-visible:outline-offset-[-2px]"
                      >
                        <span className="w-8 h-8 rounded-full bg-gray-100 flex items-center justify-center text-gray-600 font-semibold text-[11px] shrink-0">
                          {initials}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-sm font-medium text-gray-900 truncate">{patient.personal?.name}</span>
                          <span className="flex items-center gap-1 text-xs text-gray-500 tabular-nums">
                            <Phone className="w-3 h-3 shrink-0" aria-hidden />
                            {maskPhone(patient.personal?.phone, userRole) || "—"}
                          </span>
                        </span>
                        <span className={`shrink-0 inline-flex items-center h-5 px-2 rounded-md text-xs font-medium ${meta.color}`}>{meta.label}</span>
                        <ChevronRight className="w-4 h-4 text-gray-300 group-hover:text-gray-500 transition-colors shrink-0" aria-hidden />
                      </button>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <div className="flex flex-col items-center justify-center py-14 px-6 text-center">
                <Users className="w-5 h-5 text-gray-400 mb-2" aria-hidden />
                <p className="text-sm font-medium text-gray-900">No patients visited in this period</p>
                <p className="text-xs text-gray-500 mt-1">Patients appear here once they come in.</p>
              </div>
            )}
          </section>

          <div className="space-y-6">
            {/* Patient flow: one measure across stages, so one hue */}
            <section className="bg-white rounded-xl border border-gray-200 px-5 py-4" aria-label="Patient flow">
              <div className="flex items-baseline justify-between">
                <h2 className="text-[15px] font-semibold text-gray-900">Patient flow</h2>
                <span className="text-xs text-gray-500">{timeRange}</span>
              </div>
              <div className="mt-4 space-y-3.5">
                <FunnelBar label="Appointments" value={todayAppointments} max={todayAppointments} />
                <FunnelBar label="Visited" value={todayVisits} max={todayAppointments} />
                <FunnelBar label="Converted" value={convertedPatients ?? 0} max={todayAppointments} />
                <FunnelBar label="Not visited yet" value={pendingAppointments} max={todayAppointments} muted />
              </div>
              <div className="mt-4 pt-3 border-t border-gray-100 flex items-baseline justify-between">
                <span className="text-xs text-gray-500">Visit rate</span>
                <span className="text-sm font-semibold text-gray-900 tabular-nums">{conversionRate}%</span>
              </div>
            </section>

            {/* Shortcuts: compact, the primary action already sits in the header */}
            <nav className="bg-white rounded-xl border border-gray-200 overflow-hidden" aria-label="Shortcuts">
              <h2 className="px-5 pt-4 pb-2 text-[15px] font-semibold text-gray-900">Shortcuts</h2>
              <ul className="pb-2">
                {[
                  { label: "All patients", icon: Users, path: "/reception/patients" },
                  { label: "Not visited", icon: AlertCircle, path: "/reception/not-visited" },
                  { label: "Transactions", icon: IndianRupee, path: "/reception/transactions" },
                  { label: "Reports", icon: ClipboardList, path: "/reception/reports" },
                ].map(({ label, icon: Icon, path }) => (
                  <li key={label}>
                    <button
                      type="button"
                      onClick={() => router.push(path)}
                      className="group w-full flex items-center gap-3 px-5 h-10 text-sm text-gray-700 hover:bg-gray-50/80 hover:text-gray-900 transition-colors duration-150 focus-visible:outline-offset-[-2px]"
                    >
                      <Icon className="w-4 h-4 text-gray-400 group-hover:text-gray-600" aria-hidden />
                      {label}
                      <ChevronRight className="ml-auto w-4 h-4 text-gray-300 group-hover:text-gray-500" aria-hidden />
                    </button>
                  </li>
                ))}
              </ul>
            </nav>
          </div>
        </div>
      </main>
    </div>
  );
}
