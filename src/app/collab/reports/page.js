"use client";
import { useState, useEffect } from "react";
import CollabSidebar from "@/components/Sidebars/CollabSidebar";
import { COLLAB_BRANCHES } from "@/lib/branches";
import {
  Download,
  Filter,
  Search,
  Calendar,
  FileText,
  Users,
  IndianRupee,
  Activity,
  TrendingUp,
  PieChart,
  BarChart2,
  Star
} from "lucide-react";
import SmartSelect from "@/components/ui/SmartSelect";
import { Segmented, SearchField, FilterField, MoreFiltersButton, ClearButton, AdvancedFilters, selectClass } from "@/components/reports/FilterBar";
import { inputClass } from "@/components/ui";

export default function ReportsPage() {
  const [activePage, setActivePage] = useState("Reports");
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [loadingId, setLoadingId] = useState(null);
  const [showFilters, setShowFilters] = useState(false);
  const [favorites, setFavorites] = useState([]);

  const [filters, setFilters] = useState({
    period: "all",
    category: "all",
    startDate: "",
    endDate: "",
    branch: "",
    staffFilter: "",
    techniqueFilter: "",
    statusFilter: "",
    procedureFilter: "",
    paymentTypeFilter: "",
  });

  const [filterOptions, setFilterOptions] = useState({
    staff: [],
    techniques: [],
    status: [],
    branches: COLLAB_BRANCHES,
    procedures: ["hair transplant", "prp", "beard transplant", "medicine", "gfc", "mesotherapy", "Other"],
    paymentTypes: ["Booking", "Pending", "Full-payment", "Other"],
  });

  const reports = [
    {
      id: 1,
      name: "Comprehensive Patient Report",
      description: "Complete patient database with personal, medical, counselling, and surgery details",
      category: "Patient Reports",
      type: "patients-comprehensive",
      icon: Users,
      color: "blue",
    },
    {
      id: 2,
      name: "Patient Demographics Report",
      description: "Patient demographics including age, gender, profession, and location",
      category: "Patient Reports",
      type: "patients-demographics",
      icon: Users,
      color: "blue",
    },
    {
      id: 3,
      name: "Patient Status Pipeline Report",
      description: "Patient distribution across different status stages",
      category: "Patient Reports",
      type: "patients-status",
      icon: Activity,
      color: "green",
    },
    {
      id: 4,
      name: "Medical History Report",
      description: "Patient medical histories, allergies, blood group, and health conditions",
      category: "Patient Reports",
      type: "patients-medical",
      icon: FileText,
      color: "red",
    },

    {
      id: 5,
      name: "Counsellor Performance Report",
      description: "Counsellor conversion rates, packages quoted, and patient readiness metrics",
      category: "Staff Reports",
      type: "counsellors",
      icon: TrendingUp,
      color: "purple",
    },
    {
      id: 6,
      name: "Agent Referral Report",
      description: "Agent referral performance and patient acquisition metrics",
      category: "Staff Reports",
      type: "agents",
      icon: Users,
      color: "indigo",
    },
    {
      id: 7,
      name: "Doctor Performance Report",
      description: "Doctor surgery count, techniques performed, and patient outcomes",
      category: "Staff Reports",
      type: "doctors",
      icon: Activity,
      color: "blue",
    },
    {
      id: 8,
      name: "Implanter Efficiency Report",
      description: "Implanter grafts implanted, surgery efficiency, and performance metrics",
      category: "Staff Reports",
      type: "implanters",
      icon: BarChart2,
      color: "teal",
    },
    {
      id: 9,
      name: "Technician Workload Report",
      description: "Technician procedure count and workload distribution",
      category: "Staff Reports",
      type: "technicians",
      icon: Activity,
      color: "cyan",
    },

    {
      id: 10,
      name: "Surgical Technique Analysis",
      description: "Analysis of surgical techniques (FUE, TURKISH DHI, INDIAN DHI, HYBRID) with success rates",
      category: "Medical Reports",
      type: "techniques",
      icon: PieChart,
      color: "purple",
    },
    {
      id: 11,
      name: "Surgery Schedule Report",
      description: "Upcoming and completed surgeries with details",
      category: "Medical Reports",
      type: "surgery-schedule",
      icon: Calendar,
      color: "orange",
    },
    {
      id: 12,
      name: "Grafts Analysis Report",
      description: "Grafts suggested vs implanted comparison and analysis",
      category: "Medical Reports",
      type: "grafts-analysis",
      icon: BarChart2,
      color: "green",
    },
    {
      id: 13,
      name: "Counselling Outcomes Report",
      description: "Counselling success rates and surgery readiness metrics",
      category: "Medical Reports",
      type: "counselling-outcomes",
      icon: TrendingUp,
      color: "blue",
    },

    {
      id: 14,
      name: "Revenue Report",
      description: "Complete revenue analysis from all procedures and transactions",
      category: "Financial Reports",
      type: "revenue",
      icon: IndianRupee,
      color: "green",
    },
    {
      id: 15,
      name: "Expenses Report",
      description: "All business expenses and cost analysis",
      category: "Financial Reports",
      type: "expenses",
      icon: IndianRupee,
      color: "red",
    },
    {
      id: 16,
      name: "Transaction History Report",
      description: "Detailed transaction history with payment methods and types",
      category: "Financial Reports",
      type: "transactions",
      icon: FileText,
      color: "blue",
    },
    {
      id: 17,
      name: "Outstanding Payments Report",
      description: "Patients with pending payments and outstanding amounts",
      category: "Financial Reports",
      type: "outstanding-payments",
      icon: IndianRupee,
      color: "orange",
    },
    {
      id: 18,
      name: "Payment Collection Report",
      description: "Payment collection efficiency by branch and staff",
      category: "Financial Reports",
      type: "payment-collection",
      icon: TrendingUp,
      color: "purple",
    },
    {
      id: 19,
      name: "Procedure-wise Revenue Report",
      description: "Revenue breakdown by procedure type",
      category: "Financial Reports",
      type: "procedure-revenue",
      icon: PieChart,
      color: "indigo",
    },

    {
      id: 20,
      name: "Branch Performance Comparison",
      description: "Comparative analysis of all branches",
      category: "Branch Reports",
      type: "branch-comparison",
      icon: BarChart2,
      color: "blue",
    },
    {
      id: 21,
      name: "Branch Revenue Report",
      description: "Revenue analysis by branch location",
      category: "Branch Reports",
      type: "branch-revenue",
      icon: IndianRupee,
      color: "green",
    },
    {
      id: 22,
      name: "Branch Patient Volume Report",
      description: "Patient volume and conversion rates by branch",
      category: "Branch Reports",
      type: "branch-patients",
      icon: Users,
      color: "purple",
    },
  ];

  const categories = [
    "all",
    ...new Set(reports.map((report) => report.category)),
  ];

  useEffect(() => {
    fetchFilterOptions();
    loadFavorites();
  }, []);

  const fetchFilterOptions = async () => {
    try {
      const response = await fetch("/api/admin/reports/filters");
      const result = await response.json();

      if (result.success) {
        setFilterOptions((prev) => ({
          ...prev,
          staff: result.data.staff || [],
          techniques: result.data.techniques || [],
          status: result.data.status || [],
        }));
      }
    } catch (error) {
      console.error("Error fetching filter options:", error);
    }
  };

  const loadFavorites = () => {
    const saved = localStorage.getItem("favoriteReports");
    if (saved) {
      setFavorites(JSON.parse(saved));
    }
  };

  const toggleFavorite = (reportId) => {
    const newFavorites = favorites.includes(reportId)
      ? favorites.filter((id) => id !== reportId)
      : [...favorites, reportId];

    setFavorites(newFavorites);
    localStorage.setItem("favoriteReports", JSON.stringify(newFavorites));
  };

  const filteredReports = reports.filter((report) => {
    const matchesSearch =
      report.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      report.description.toLowerCase().includes(searchTerm.toLowerCase()) ||
      report.category.toLowerCase().includes(searchTerm.toLowerCase());

    const matchesCategory =
      filters.category === "all" || report.category === filters.category;

    return matchesSearch && matchesCategory;
  });

  const downloadExcel = async (reportType, reportId, reportName) => {
    setLoadingId(reportId);

    try {
      const params = new URLSearchParams({
        type: reportType,
        period: filters.period,
        ...(filters.startDate && { startDate: filters.startDate }),
        ...(filters.endDate && { endDate: filters.endDate }),
        ...(filters.branch && { branch: filters.branch }),
        ...(filters.staffFilter && { staffFilter: filters.staffFilter }),
        ...(filters.techniqueFilter && { techniqueFilter: filters.techniqueFilter }),
        ...(filters.statusFilter && { statusFilter: filters.statusFilter }),
        ...(filters.procedureFilter && { procedureFilter: filters.procedureFilter }),
        ...(filters.paymentTypeFilter && { paymentTypeFilter: filters.paymentTypeFilter }),
      });

      const response = await fetch(`/api/admin/reports?${params}`);
      const result = await response.json();

      if (!result.success) {
        throw new Error(result.message);
      }

      const { utils, writeFile } = await import("xlsx");
      const wb = utils.book_new();
      const ws = utils.json_to_sheet(result.data);

      const maxWidth = 50;
      const colWidths = Object.keys(result.data[0] || {}).map(key => ({
        wch: Math.min(Math.max(key.length, 10), maxWidth)
      }));
      ws['!cols'] = colWidths;

      utils.book_append_sheet(wb, ws, "Report");

      const fileName = `${reportName.replace(/\s+/g, '_')}_${new Date().toISOString().split("T")[0]}.xlsx`;
      writeFile(wb, fileName);

      alert(`Report downloaded successfully: ${fileName}`);
    } catch (error) {
      console.error("Download error:", error);
      alert("Error: " + error.message);
    } finally {
      setLoadingId(null);
    }
  };

  const clearFilters = () => {
    setFilters({
      period: "all",
      category: "all",
      startDate: "",
      endDate: "",
      branch: "",
      staffFilter: "",
      techniqueFilter: "",
      statusFilter: "",
      procedureFilter: "",
      paymentTypeFilter: "",
    });
  };

  const showDateRange = filters.period === "custom";

  return (
    <div className="flex min-h-screen bg-gray-50">
      <CollabSidebar
        sidebarOpen={sidebarOpen}
        setSidebarOpen={setSidebarOpen}
        activePage={activePage}
        setActivePage={setActivePage}
      />

      <div className="flex-1 p-8 overflow-auto">
        <div className="max-w-7xl mx-auto">
          <div className="mb-8">
            <h1 className="text-3xl font-bold text-gray-900 mb-2">
              Reports Dashboard
            </h1>
            <p className="text-gray-600">
              Generate and download comprehensive reports for your clinic
            </p>
          </div>

          <section aria-label="Report filters" className="bg-white rounded-xl border border-gray-200 p-4 mb-6 space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <SearchField value={searchTerm} onChange={setSearchTerm} className="flex-1 min-w-56" />
              <SmartSelect
                aria-label="Category"
                value={filters.category}
                onChange={(e) => setFilters((prev) => ({ ...prev, category: e.target.value }))}
                className={inputClass(false, "w-48 pr-8")}
              >
                {categories.map((category) => (
                  <option key={category} value={category}>
                    {category === "all" ? "All categories" : category}
                  </option>
                ))}
              </SmartSelect>
              <MoreFiltersButton
                open={showFilters}
                count={[filters.branch, filters.staffFilter, filters.techniqueFilter, filters.statusFilter, filters.procedureFilter, filters.paymentTypeFilter].filter(Boolean).length}
                onClick={() => setShowFilters(!showFilters)}
              />
              {Object.entries(filters).some(([k, v]) => v && v !== "all") && <ClearButton onClick={clearFilters} />}
              <span className="ml-auto text-xs text-gray-500 tabular-nums">
                {filteredReports.length} report{filteredReports.length !== 1 ? "s" : ""}
              </span>
            </div>

            <FilterField inline label="Period">
              <Segmented
                label="Period"
                options={[
                  { value: "all", label: "All time" },
                  { value: "daily", label: "Today" },
                  { value: "weekly", label: "This week" },
                  { value: "monthly", label: "This month" },
                  { value: "custom", label: "Custom" },
                ]}
                value={filters.period}
                onChange={(v) => setFilters((prev) => ({ ...prev, period: v }))}
              />
            </FilterField>

            {showDateRange && (
              <div className="flex flex-wrap items-end gap-3 sm:pl-17">
                  <FilterField label="From">
                    <input
                      type="date"
                      value={filters.startDate}
                      onChange={(e) => setFilters((prev) => ({ ...prev, startDate: e.target.value }))}
                      className={inputClass(false, "w-40")}
                    />
                  </FilterField>
                  <FilterField label="To">
                    <input
                      type="date"
                      value={filters.endDate}
                      min={filters.startDate}
                      onChange={(e) => setFilters((prev) => ({ ...prev, endDate: e.target.value }))}
                      className={inputClass(false, "w-40")}
                    />
                  </FilterField>
              </div>
            )}

            {showFilters && (
              <AdvancedFilters cols="lg:grid-cols-3">
                  <FilterField label="Branch">
                    <SmartSelect
                      value={filters.branch}
                      onChange={(e) => setFilters((prev) => ({ ...prev, branch: e.target.value }))}
                      className={selectClass}
                    >
                      <option value="">All branches</option>
                      {filterOptions.branches.map((v) => (
                        <option key={v} value={v}>{v}</option>
                      ))}
                    </SmartSelect>
                  </FilterField>
                  <FilterField label="Staff member">
                    <SmartSelect
                      value={filters.staffFilter}
                      onChange={(e) => setFilters((prev) => ({ ...prev, staffFilter: e.target.value }))}
                      className={selectClass}
                    >
                      <option value="">All staff</option>
                      {filterOptions.staff.map((v) => (
                        <option key={v} value={v}>{v}</option>
                      ))}
                    </SmartSelect>
                  </FilterField>
                  <FilterField label="Surgical technique">
                    <SmartSelect
                      value={filters.techniqueFilter}
                      onChange={(e) => setFilters((prev) => ({ ...prev, techniqueFilter: e.target.value }))}
                      className={selectClass}
                    >
                      <option value="">All techniques</option>
                      {filterOptions.techniques.map((v) => (
                        <option key={v} value={v}>{v}</option>
                      ))}
                    </SmartSelect>
                  </FilterField>
                  <FilterField label="Patient status">
                    <SmartSelect
                      value={filters.statusFilter}
                      onChange={(e) => setFilters((prev) => ({ ...prev, statusFilter: e.target.value }))}
                      className={selectClass}
                    >
                      <option value="">All statuses</option>
                      {filterOptions.status.map((v) => (
                        <option key={v} value={v}>{v}</option>
                      ))}
                    </SmartSelect>
                  </FilterField>
                  <FilterField label="Procedure type">
                    <SmartSelect
                      value={filters.procedureFilter}
                      onChange={(e) => setFilters((prev) => ({ ...prev, procedureFilter: e.target.value }))}
                      className={selectClass}
                    >
                      <option value="">All procedures</option>
                      {filterOptions.procedures.map((v) => (
                        <option key={v} value={v}>{v}</option>
                      ))}
                    </SmartSelect>
                  </FilterField>
                  <FilterField label="Payment type">
                    <SmartSelect
                      value={filters.paymentTypeFilter}
                      onChange={(e) => setFilters((prev) => ({ ...prev, paymentTypeFilter: e.target.value }))}
                      className={selectClass}
                    >
                      <option value="">All payment types</option>
                      {filterOptions.paymentTypes.map((v) => (
                        <option key={v} value={v}>{v}</option>
                      ))}
                    </SmartSelect>
                  </FilterField>
              </AdvancedFilters>
            )}
          </section>

          <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
            {filteredReports.length > 0 ? (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {filteredReports.map((report) => {
                  const Icon = report.icon;
                  const isFavorite = favorites.includes(report.id);

                  return (
                    <div
                      key={report.id}
                      className="relative bg-white border-2 border-gray-200 rounded-xl p-6 hover:border-blue-400 hover:shadow-lg transition-all duration-200"
                    >
                      <button
                        onClick={() => toggleFavorite(report.id)}
                        className="absolute top-4 right-4 p-2 rounded-full hover:bg-gray-100 transition-colors"
                      >
                        <Star
                          className={`w-5 h-5 ${isFavorite ? 'fill-yellow-500 text-yellow-500' : 'text-gray-400'}`}
                        />
                      </button>

                      <div className={`inline-flex p-3 rounded-xl bg-${report.color}-100 mb-4`}>
                        <Icon className={`w-6 h-6 text-${report.color}-600`} />
                      </div>

                      <h3 className="text-lg font-bold text-gray-900 mb-2 pr-8">
                        {report.name}
                      </h3>
                      <p className="text-sm text-gray-600 mb-4 line-clamp-2">
                        {report.description}
                      </p>

                      <span
                        className={`inline-flex items-center px-3 py-1 rounded-full text-xs font-medium mb-4 ${
                          report.category === "Patient Reports"
                            ? "bg-blue-100 text-blue-800"
                            : report.category === "Staff Reports"
                            ? "bg-purple-100 text-purple-800"
                            : report.category === "Medical Reports"
                            ? "bg-green-100 text-green-800"
                            : report.category === "Financial Reports"
                            ? "bg-orange-100 text-orange-800"
                            : "bg-indigo-100 text-indigo-800"
                        }`}
                      >
                        {report.category}
                      </span>

                      <button
                        onClick={() => downloadExcel(report.type, report.id, report.name)}
                        disabled={loadingId === report.id}
                        className="w-full flex items-center justify-center gap-2 bg-blue-600 hover:bg-blue-700 disabled:bg-blue-400 text-white px-4 py-3 rounded-lg font-medium transition-colors"
                      >
                        {loadingId === report.id ? (
                          <>
                            <svg
                              className="animate-spin h-5 w-5 text-white"
                              xmlns="http://www.w3.org/2000/svg"
                              fill="none"
                              viewBox="0 0 24 24"
                            >
                              <circle
                                className="opacity-25"
                                cx="12"
                                cy="12"
                                r="10"
                                stroke="currentColor"
                                strokeWidth="4"
                              ></circle>
                              <path
                                className="opacity-75"
                                fill="currentColor"
                                d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
                              ></path>
                            </svg>
                            Downloading...
                          </>
                        ) : (
                          <>
                            <Download className="w-5 h-5" />
                            Download Excel
                          </>
                        )}
                      </button>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="text-center py-16">
                <FileText className="w-12 h-12 text-gray-400 mx-auto mb-4" />
                <h3 className="text-xl font-semibold text-gray-900 mb-2">
                  No reports found
                </h3>
                <p className="text-gray-600 mb-6">
                  Try adjusting your search or filters
                </p>
                <button
                  onClick={clearFilters}
                  className="inline-flex items-center gap-2 px-6 py-3 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors font-medium"
                >
                  Clear All Filters
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}