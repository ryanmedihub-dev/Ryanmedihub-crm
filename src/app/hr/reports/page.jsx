"use client";

import { useState } from "react";
import {
  Download,
  FileText,
  Users,
  UserCheck,
  UserX,
  Calendar,
  BarChart2,
  Clock,
} from "lucide-react";
import HRSidebar from "@/components/Sidebars/HRSidebar";
import { toneClass } from "@/components/dashboard/StatCard";
import { buttonClass } from "@/components/ui";

const reports = [
  {
    id: "employees",
    title: "All Employees Report",
    description: "Complete list of all employees with role, contact, and status",
    icon: Users,
    color: "violet",
    includes: ["Name, Phone, Email", "Role & Active Status", "Linked Patient Count", "Date Joined"],
  },
  {
    id: "employees-by-role",
    title: "Employees by Role",
    description: "Summary of employee count grouped by role",
    icon: BarChart2,
    color: "blue",
    includes: ["Role Name", "Total Count", "Active Count", "Inactive Count"],
  },
  {
    id: "candidates",
    title: "All Candidates Report",
    description: "Full candidate list with application details and evaluation scores",
    icon: FileText,
    color: "emerald",
    includes: ["Name, Position, Contact", "Experience & Salary", "Application Status", "HR Comments & Remarks"],
  },
  {
    id: "candidates",
    title: "Selected Candidates",
    description: "List of candidates who have been selected",
    icon: UserCheck,
    color: "teal",
    includes: ["Candidate Details", "Position Applied", "Expected Salary", "Previous Company"],
    statusFilter: "Selected",
  },
  {
    id: "candidates",
    title: "Rejected Candidates",
    description: "List of candidates who have been rejected",
    icon: UserX,
    color: "red",
    includes: ["Candidate Details", "Position Applied", "Rejection Stage", "Final Remarks"],
    statusFilter: "Rejected",
  },
  {
    id: "interview-schedule",
    title: "Interview Schedule",
    description: "All candidates with scheduled interviews sorted by date",
    icon: Calendar,
    color: "amber",
    includes: ["Candidate Name & Contact", "Position", "Interview Date", "Experience & Salary"],
  },
];

export default function HRReportsPage() {
  const [loading, setLoading] = useState({});
  const [filters, setFilters] = useState({ startDate: "", endDate: "" });

  const downloadReport = async (report) => {
    const key = report.title;
    setLoading((prev) => ({ ...prev, [key]: true }));

    try {
      const params = new URLSearchParams({ type: report.id });
      if (filters.startDate) params.append("startDate", filters.startDate);
      if (filters.endDate) params.append("endDate", filters.endDate);
      if (report.statusFilter) params.append("status", report.statusFilter);

      const res = await fetch(`/api/hr/reports?${params}`);
      const data = await res.json();

      if (data.success && data.csvData) {
        const blob = new Blob([data.csvData], { type: "text/csv" });
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `${data.filename}-${new Date().toISOString().split("T")[0]}.csv`;
        a.click();
        window.URL.revokeObjectURL(url);
      } else {
        alert(data.message || "Failed to generate report");
      }
    } catch (err) {
      console.error("Report download error:", err);
      alert("Failed to download report. Please try again.");
    } finally {
      setLoading((prev) => ({ ...prev, [key]: false }));
    }
  };

  return (
    <div className="flex min-h-screen bg-gray-50">
      <HRSidebar />

      <main className="flex-1 min-w-0">
        <div className="px-4 sm:px-6 lg:px-8 py-6 max-w-5xl">
          <div className="mb-6">
            <h1 className="text-xl font-semibold tracking-tight text-gray-900">Reports</h1>
            <p className="mt-1 text-sm text-gray-500">Download HR reports in CSV format</p>
          </div>

          <div className="mb-4 flex flex-wrap items-center gap-2">
            <span className="text-[13px] text-gray-500 mr-1">Date range</span>
            <input type="date" aria-label="From" value={filters.startDate}
              onChange={(e) => setFilters((f) => ({ ...f, startDate: e.target.value }))} className="h-9 px-3 text-sm text-gray-900 bg-white border border-gray-200 rounded-lg shadow-xs hover:border-gray-300 focus:outline-none focus:border-indigo-500 focus:ring-3 focus:ring-indigo-500/15 transition-[border-color,box-shadow] duration-150" />
            <span className="text-gray-400 text-sm">to</span>
            <input type="date" aria-label="To" value={filters.endDate}
              onChange={(e) => setFilters((f) => ({ ...f, endDate: e.target.value }))} className="h-9 px-3 text-sm text-gray-900 bg-white border border-gray-200 rounded-lg shadow-xs hover:border-gray-300 focus:outline-none focus:border-indigo-500 focus:ring-3 focus:ring-indigo-500/15 transition-[border-color,box-shadow] duration-150" />
            {(filters.startDate || filters.endDate) && (
              <button onClick={() => setFilters({ startDate: "", endDate: "" })}
                className="h-9 px-2 text-[13px] font-medium text-gray-500 hover:text-gray-900 transition-colors duration-150">
                Clear dates
              </button>
            )}
          </div>

          <ul className="bg-white border border-gray-200 rounded-xl divide-y divide-gray-100">
            {reports.map((report, idx) => (
              <li key={idx} className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:gap-6">
                <report.icon className="hidden sm:block h-4 w-4 shrink-0 text-gray-400" aria-hidden />
                <div className="min-w-0 flex-1">
                  <h2 className="text-sm font-semibold text-gray-900">{report.title}</h2>
                  <p className="mt-0.5 text-[13px] text-gray-500">{report.description}</p>
                  <p className="mt-1.5 text-xs text-gray-400"><span className="text-gray-500">Includes:</span> {report.includes.join(" · ")}</p>
                </div>
                <button
                  onClick={() => downloadReport(report)}
                  disabled={loading[report.title]}
                  type="button"
                  className={buttonClass("secondary", "sm", "shrink-0 self-start sm:self-center")}
                >
                  {loading[report.title] ? (
                    <>
                      <div className="animate-spin rounded-full h-3.5 w-3.5 border-2 border-gray-200 border-t-gray-600" />
                      Generating…
                    </>
                  ) : (
                    <>
                      <Download className="h-3.5 w-3.5" />
                      Download CSV
                    </>
                  )}
                </button>
              </li>
            ))}
          </ul>

          <div className="mt-5 flex gap-3 text-[13px] text-gray-500">
            <FileText className="h-4 w-4 shrink-0 mt-0.5 text-gray-400" aria-hidden />
            <div>
              <p className="font-medium text-gray-700">Report information</p>
              <ul className="mt-1 space-y-0.5">
                <li>All reports are downloaded in CSV format</li>
                <li>Use the date range filter to scope reports to a specific period</li>
                <li>Leave dates empty to include all records</li>
              </ul>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
