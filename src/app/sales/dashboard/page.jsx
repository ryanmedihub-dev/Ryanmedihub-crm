"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Users,
  UserPlus,
  TrendingUp,
  CheckCircle,
  XCircle,
  IndianRupee,
} from "lucide-react";
import Topbar from "@/components/Topbar";
import MetricCard from "@/components/MetricCard";
import SalesSidebar from "../../../components/Sidebars/SalesSidebar";



export default function SalesDashboard() {
  const router = useRouter();
  const [activePage, setActivePage] = useState("Dashboard");
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const [branch, setBranch] = useState("All");
  const [dateRange, setDateRange] = useState("Today");
  const [customDates, setCustomDates] = useState({ from: "", to: "" });

  const [loading, setLoading] = useState(true);
  const [dashboardData, setDashboardData] = useState({
    totalLeads: 0,
    newPatients: 0,
    contacted: 0,
    converted: 0,
    notConverted: 0,
    revenue: 0,
    activeAgents: 0,
    agentPerformance: [],
    trends: {
      totalLeads: 0,
      newPatients: 0,
      contacted: 0,
      converted: 0,
      revenue: 0
    }
  });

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
      } else {
        throw new Error(responseData.error || "Failed to fetch data");
      }
    } catch (err) {
      console.error("Error fetching admin dashboard:", err);
      setDashboardData({
        totalLeads: 0,
        newPatients: 0,
        contacted: 0,
        converted: 0,
        notConverted: 0,
        revenue: 0,
        activeAgents: 0,
        agentPerformance: [],
        trends: {
          totalLeads: 0,
          newPatients: 0,
          contacted: 0,
          converted: 0,
          revenue: 0
        }
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, [branch, dateRange, customDates]);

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

  return (
    <div className="flex min-h-screen bg-gray-50">
      <SalesSidebar
        sidebarOpen={sidebarOpen}
        setSidebarOpen={setSidebarOpen}
        activePage={activePage}
        setActivePage={setActivePage}
      />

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
        />


          {loading ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-px bg-gray-100 border border-gray-200 rounded-xl overflow-hidden [&>*]:rounded-none [&>*]:border-0 mb-6" aria-busy="true">
              {Array.from({ length: 6 }, (_, i) => (
                <div key={i} className="bg-white px-5 py-4">
                  <div className="h-3.5 w-20 bg-gray-100 rounded animate-pulse" />
                  <div className="mt-3 h-7 w-14 bg-gray-100 rounded animate-pulse" />
                </div>
              ))}
            </div>
          ) : (
            <>
              <div className="stagger grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-px bg-gray-100 border border-gray-200 rounded-xl overflow-hidden [&>*]:rounded-none [&>*]:border-0 mb-6">
                <MetricCard
                  title="Appointments"
                  value={dashboardData?.totalLeads || 0}
                  icon={Users}
                  color="blue"
                  trend={dashboardData?.trends?.totalLeads}
                  onClick={() => handleMetricClick("totalLeads")}
                />
                <MetricCard
                  title="Not Visited"
                  value={dashboardData?.newPatients || 0}
                  icon={UserPlus}
                  color="green"
                  trend={dashboardData?.trends?.newPatients}
                  onClick={() => handleMetricClick("newPatients")}
                />
                <MetricCard
                  title="Active Agents"
                  value={dashboardData?.activeAgents || 0}
                  icon={TrendingUp}
                  color="orange"
                  trend={0}
                  onClick={() => handleMetricClick("agents")}
                />
                <MetricCard
                  title="Converted"
                  value={dashboardData?.converted || 0}
                  icon={CheckCircle}
                  color="teal"
                  trend={dashboardData?.trends?.converted}
                  onClick={() => handleMetricClick("converted")}
                />
                <MetricCard
                  title="Not Converted"
                  value={dashboardData?.notConverted || 0}
                  icon={XCircle}
                  color="red"
                  trend={0}
                  onClick={() => handleMetricClick("notConverted")}
                />
                <MetricCard
                  title="Revenue"
                  value={formatCurrency(dashboardData?.revenue)}
                  icon={IndianRupee}
                  color="emerald"
                  trend={dashboardData?.trends?.revenue}
                  onClick={() => handleMetricClick("revenue")}
                />
              </div>

              <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
                <div className="px-5 py-3.5 border-b border-gray-100">
                  <div className="flex items-center justify-between">
                    <div>
                      <h2 className="text-[15px] font-semibold text-gray-900">
                        Agent performance
                      </h2>
                      <p className="text-xs text-gray-500 mt-0.5">
                        Top 5 by leads in this period
                      </p>
                    </div>
                    <button
                      onClick={() => router.push("/sales/agents")}
                      type="button"
                      className="press h-8 px-2.5 rounded-md text-[13px] font-medium text-gray-600 hover:bg-gray-100 hover:text-gray-900 transition-colors"
                    >
                      View all
                    </button>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  {dashboardData?.agentPerformance?.length > 0 ? (
                    <table className="min-w-full text-sm">
                      <thead className="bg-gray-50/80 border-b border-gray-200">
                        <tr>
                          <th className="px-5 h-10 text-left text-xs font-medium text-gray-500">
                            Agent
                          </th>
                          <th className="px-5 h-10 text-left text-xs font-medium text-gray-500">
                            Branch
                          </th>
                          <th className="px-5 h-10 text-right text-xs font-medium text-gray-500">
                            Leads
                          </th>
                          <th className="px-5 h-10 text-right text-xs font-medium text-gray-500">
                            Converted
                          </th>
                          <th className="px-5 h-10 text-right text-xs font-medium text-gray-500">
                            Conversion
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-100">
                        {dashboardData.agentPerformance.slice(0, 5).map((agent, index) => (
                          <tr
                            key={index}
                            className="hover:bg-gray-50/80 transition-colors duration-150 cursor-pointer"
                            onClick={() => router.push(`/sales/agents`)}
                          >
                            <td className="px-5 py-2.5 whitespace-nowrap">
                              <div className="flex items-center">
                                <div className="shrink-0 h-8 w-8 bg-gray-100 rounded-full flex items-center justify-center">
                                  <span className="text-gray-600 font-semibold text-xs">
                                    {agent.name?.charAt(0)?.toUpperCase() || "A"}
                                  </span>
                                </div>
                                <div className="ml-3">
                                  <div className="text-sm font-medium text-gray-900">
                                    {agent.name || "N/A"}
                                  </div>
                                  <div className="text-xs text-gray-500 tabular-nums">
                                    {agent.email || agent.phone || "N/A"}
                                  </div>
                                </div>
                              </div>
                            </td>
                            <td className="px-5 py-2.5 whitespace-nowrap">
                              <span className="text-gray-600">{agent.branch || "—"}</span>
                            </td>
                            <td className="px-5 py-2.5 whitespace-nowrap">
                              <div className="text-right text-gray-900 tabular-nums">
                                {agent.totalLeads || 0}
                              </div>
                            </td>
                            <td className="px-5 py-2.5 whitespace-nowrap">
                              <div className="text-right text-gray-900 tabular-nums">
                                {agent.converted || 0}
                              </div>
                            </td>
                            <td className="px-5 py-2.5 whitespace-nowrap">
                              <div className="flex items-center justify-end gap-3">
                                <div className="w-20 bg-gray-100 rounded-full h-1.5">
                                  <div
                                    className="bg-indigo-500 h-1.5 rounded-full"
                                    style={{ width: `${agent.conversionRate || 0}%` }}
                                  ></div>
                                </div>
                                <span className="w-11 text-right text-gray-900 tabular-nums">
                                  {agent.conversionRate || 0}%
                                </span>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  ) : (
                    <div className="text-center py-12">
                      <Users className="mx-auto h-5 w-5 text-gray-400" aria-hidden />
                      <h3 className="mt-2 text-sm font-medium text-gray-900">
                        No agent data
                      </h3>
                      <p className="mt-1 text-sm text-gray-500">
                        Agent performance will appear here once data is available.
                      </p>
                    </div>
                  )}
                </div>
              </div>
            </>
          )}
      </main>
    </div>
  );
}