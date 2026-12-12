"use client";

import { useState, useMemo, useEffect } from "react";
import { PAYABLE_PURPOSES, payablePurposeLabel } from "@/constants/payablePurposes";
import {
  Filter,
  Search,
  Calendar,
  Users,
  IndianRupee,
  Star,
  X,
  RefreshCw,
  ChevronDown,
  Package,
  HeartPulse,
  FileBarChart,
  Loader2,
  ShieldAlert,
} from "lucide-react";
import {
  BRANCHES, DATE_PRESETS, TECHNIQUES, PROCEDURES, PAYMENT_TYPES,
  PATIENT_STATUSES, REPORTS, CATEGORIES,
} from "./reportsConfig";
import { buildDateRange, downloadReport } from "./reportExport";
import ReportCard from "./ReportCard";
import Toast from "./Toast";
import SmartSelect from "@/components/ui/SmartSelect";
import { Segmented, SearchField, FilterField, MoreFiltersButton, ClearButton, AdvancedFilters, selectClass } from "@/components/reports/FilterBar";
import { buttonClass, inputClass } from "@/components/ui";

export default function AdminReportsPage() {
  const [loadingId, setLoadingId] = useState(null);
  const [toast, setToast] = useState(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [activeCategory, setActiveCategory] = useState("All");
  // ?category=Financial Reports opens that column (linked from Close Book).
  useEffect(() => {
    const cat = new URLSearchParams(window.location.search).get("category");
    if (cat) setActiveCategory(cat);
  }, []);
  const [showFilters, setShowFilters] = useState(false);
  const [favorites, setFavorites] = useState(() => {
    try { return JSON.parse(localStorage.getItem("admin_favoriteReports") || "[]"); }
    catch { return []; }
  });

  const [datePreset, setDatePreset] = useState("last30");
  const [customDates, setCustomDates] = useState({ from: "", to: "" });
  const [pendingCustom, setPendingCustom] = useState({ from: "", to: "" });
  const [filters, setFilters] = useState({
    branch: "All",
    status: "",
    technique: "",
    staff: "",
    procedure: "",
    paymentType: "",
    payableType: "",
  });

  const showToast = (title, message, type = "success") => {
    setToast({ title, message, type });
    setTimeout(() => setToast(null), 5000);
  };

  const toggleFavorite = (id) => {
    const next = favorites.includes(id)
      ? favorites.filter((f) => f !== id)
      : [...favorites, id];
    setFavorites(next);
    try { localStorage.setItem("admin_favoriteReports", JSON.stringify(next)); } catch {}
  };

  const clearFilters = () => {
    setDatePreset("last30");
    setCustomDates({ from: "", to: "" });
    setPendingCustom({ from: "", to: "" });
    setFilters({ branch: "All", status: "", technique: "", staff: "", procedure: "", paymentType: "", payableType: "" });
    setSearchTerm("");
  };

  const applyCustomDates = () => {
    if (!pendingCustom.from) return;
    setCustomDates(pendingCustom);
    setDatePreset("custom");
  };

  const visibleReports = useMemo(() => {
    let list = REPORTS;
    if (activeCategory !== "All") list = list.filter((r) => r.category === activeCategory);
    if (searchTerm.trim()) {
      const s = searchTerm.toLowerCase();
      list = list.filter(
        (r) =>
          r.name.toLowerCase().includes(s) ||
          r.description.toLowerCase().includes(s) ||
          r.category.toLowerCase().includes(s)
      );
    }
    return [...list].sort((a, b) => {
      const af = favorites.includes(a.id);
      const bf = favorites.includes(b.id);
      if (af && !bf) return -1;
      if (!af && bf) return 1;
      return 0;
    });
  }, [activeCategory, searchTerm, favorites]);

  const activeFilterCount = [
    filters.branch !== "All" && filters.branch,
    filters.status,
    filters.technique,
    filters.procedure,
    filters.paymentType,
    filters.payableType,
    datePreset !== "last30" && datePreset !== "allTime" && datePreset,
  ].filter(Boolean).length;

  const handleDownload = async (report) => {
    setLoadingId(report.id);
    try {
      const result = await downloadReport(report, { datePreset, customDates, filters });

      if (result.empty) {
        showToast("No Data Found", "Try adjusting the date range or filters.", "error");
        return;
      }

      showToast("Report Downloaded!", `${result.rowCount} records saved as ${result.fileName}`);
    } catch (err) {
      console.error(err);
      showToast("Download Failed", err.message, "error");
    } finally {
      setLoadingId(null);
    }
  };

  const categoryCounts = useMemo(() => {
    const counts = {};
    CATEGORIES.forEach((cat) => {
      counts[cat] = cat === "All" ? REPORTS.length : REPORTS.filter((r) => r.category === cat).length;
    });
    return counts;
  }, []);

  return (
    <div className="flex min-h-screen bg-gray-50">

      <div className="flex-1 overflow-auto">
        <div className="p-4 sm:p-6 lg:p-8">
          <div className="max-w-7xl mx-auto space-y-6">

            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <div>
                <div className="flex items-center gap-3 mb-1">
                  <div className="w-9 h-9 rounded-xl bg-linear-to-br from-amber-500 via-orange-500 to-red-500 flex items-center justify-center shadow-md">
                    <FileBarChart className="w-5 h-5 text-white" />
                  </div>
                  <h1 className="text-2xl font-bold text-gray-900">Reports Center</h1>
                </div>
                <p className="text-sm text-gray-500 ml-12">
                  Generate and download {REPORTS.length} report & log types across all modules
                </p>
              </div>

              <div className="flex items-center gap-3 ml-12 sm:ml-0">
                <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-amber-50 border border-amber-200">
                  <Star className="w-4 h-4 text-amber-500 fill-amber-500" />
                  <span className="text-sm font-semibold text-amber-700">{favorites.length} Favorited</span>
                </div>
              </div>
            </div>

            <section aria-label="Report filters" className="bg-white rounded-xl border border-gray-200 p-4 space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <SearchField value={searchTerm} onChange={setSearchTerm} placeholder="Search reports by name or category" className="flex-1 min-w-56" />
                <MoreFiltersButton
                  open={showFilters}
                  count={[filters.status, filters.technique, filters.procedure, filters.paymentType, filters.payableType].filter(Boolean).length}
                  onClick={() => setShowFilters(!showFilters)}
                />
                {(activeFilterCount > 0 || searchTerm) && <ClearButton onClick={clearFilters} />}
              </div>

              <FilterField inline label="Date">
                <Segmented label="Date range" options={DATE_PRESETS} value={datePreset} onChange={setDatePreset} />
              </FilterField>

              {datePreset === "custom" && (
                <div className="flex flex-wrap items-end gap-3 sm:pl-17">
                  <FilterField label="From">
                    <input
                      type="date"
                      value={pendingCustom.from}
                      onChange={(e) => setPendingCustom((p) => ({ ...p, from: e.target.value }))}
                      className={inputClass(false, "w-40")}
                    />
                  </FilterField>
                  <FilterField label="To">
                    <input
                      type="date"
                      value={pendingCustom.to}
                      min={pendingCustom.from}
                      onChange={(e) => setPendingCustom((p) => ({ ...p, to: e.target.value }))}
                      className={inputClass(false, "w-40")}
                    />
                  </FilterField>
                  <button type="button" onClick={applyCustomDates} disabled={!pendingCustom.from} className={buttonClass("primary")}>
                    Apply
                  </button>
                  {customDates.from && (
                    <span className="pb-2.5 text-xs text-gray-500 tabular-nums">
                      Applied: {customDates.from} – {customDates.to || customDates.from}
                    </span>
                  )}
                </div>
              )}

              <FilterField inline label="Branch">
                <Segmented label="Branch" options={BRANCHES} value={filters.branch} onChange={(b) => setFilters((f) => ({ ...f, branch: b }))} />
              </FilterField>

              {showFilters && (
                <AdvancedFilters cols="lg:grid-cols-5">
                  <FilterField label="Patient status">
                    <SmartSelect
                      value={filters.status}
                      onChange={(e) => setFilters((f) => ({ ...f, status: e.target.value }))}
                      className={selectClass}
                    >
                      <option value="">All statuses</option>
                      {PATIENT_STATUSES.map((v) => (
                        <option key={v} value={v}>{v.replace(/_/g, " ")}</option>
                      ))}
                    </SmartSelect>
                  </FilterField>
                  <FilterField label="Technique">
                    <SmartSelect
                      value={filters.technique}
                      onChange={(e) => setFilters((f) => ({ ...f, technique: e.target.value }))}
                      className={selectClass}
                    >
                      <option value="">All techniques</option>
                      {TECHNIQUES.map((v) => (
                        <option key={v} value={v}>{v}</option>
                      ))}
                    </SmartSelect>
                  </FilterField>
                  <FilterField label="Procedure">
                    <SmartSelect
                      value={filters.procedure}
                      onChange={(e) => setFilters((f) => ({ ...f, procedure: e.target.value }))}
                      className={selectClass}
                    >
                      <option value="">All procedures</option>
                      {PROCEDURES.map((v) => (
                        <option key={v} value={v}>{v}</option>
                      ))}
                    </SmartSelect>
                  </FilterField>
                  <FilterField label="Payment type">
                    <SmartSelect
                      value={filters.paymentType}
                      onChange={(e) => setFilters((f) => ({ ...f, paymentType: e.target.value }))}
                      className={selectClass}
                    >
                      <option value="">All payment types</option>
                      {PAYMENT_TYPES.map((v) => (
                        <option key={v} value={v}>{v}</option>
                      ))}
                    </SmartSelect>
                  </FilterField>
                  <FilterField label="Payable type" hint="Applies to the Payables report. Pick Rent for just the rent ledger.">
                    <SmartSelect
                      value={filters.payableType}
                      onChange={(e) => setFilters((f) => ({ ...f, payableType: e.target.value }))}
                      className={selectClass}
                    >
                      <option value="">All payable types</option>
                      {PAYABLE_PURPOSES.map((v) => (
                        <option key={v} value={v}>{payablePurposeLabel(v)}</option>
                      ))}
                    </SmartSelect>
                  </FilterField>
                </AdvancedFilters>
              )}
            </section>

            <div role="tablist" aria-label="Report categories" className="flex items-center gap-1 overflow-x-auto pb-1 scrollbar-hide">
              {CATEGORIES.map((cat) => {
                const on = activeCategory === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    role="tab"
                    aria-selected={on}
                    onClick={() => setActiveCategory(cat)}
                    className={`inline-flex items-center gap-1.5 h-8 px-3 rounded-lg text-[13px] font-medium whitespace-nowrap transition-colors duration-150 ${
                      on ? "bg-indigo-50 text-indigo-700" : "text-gray-600 hover:bg-gray-100 hover:text-gray-900"
                    }`}
                  >
                    {cat}
                    <span className={`text-xs tabular-nums ${on ? "text-indigo-600" : "text-gray-400"}`}>{categoryCounts[cat]}</span>
                  </button>
                );
              })}
            </div>

            {visibleReports.length === 0 ? (
              <div className="bg-white rounded-2xl border border-gray-200 p-16 text-center">
                <Search className="w-12 h-12 text-gray-300 mx-auto mb-4" />
                <p className="text-gray-500 font-medium">No reports match your search.</p>
                <button
                  onClick={() => { setSearchTerm(""); setActiveCategory("All"); }}
                  className="mt-3 text-sm text-amber-600 hover:underline"
                >
                  Clear search
                </button>
              </div>
            ) : (
              <>
                <div className="flex items-center justify-between">
                  <p className="text-sm text-gray-500 font-medium">
                    Showing <span className="font-bold text-gray-900">{visibleReports.length}</span> reports
                    {searchTerm && ` for "${searchTerm}"`}
                  </p>
                  {loadingId && (
                    <div className="flex items-center gap-2 text-sm text-amber-600 font-medium">
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Generating report...
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                  {visibleReports.map((report) => (
                    <ReportCard
                      key={report.id}
                      report={report}
                      filters={filters}
                      loadingId={loadingId}
                      favorites={favorites}
                      onDownload={handleDownload}
                      onToggleFavorite={toggleFavorite}
                    />
                  ))}
                </div>
              </>
            )}

            <div className="bg-white rounded-2xl border border-gray-200 shadow-sm p-5">
              <h3 className="text-sm font-bold text-gray-900 mb-3">
                Quick Reference — Report Coverage
              </h3>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {[
                  { label: "Patient Reports",   count: 7, color: "bg-blue-50 text-blue-700 border-blue-200",     icon: HeartPulse,  cat: "Patient Reports" },
                  { label: "Staff Reports",     count: 6, color: "bg-purple-50 text-purple-700 border-purple-200", icon: Users,       cat: "Staff Reports" },
                  { label: "Financial Reports", count: 13, color: "bg-emerald-50 text-emerald-700 border-emerald-200", icon: IndianRupee, cat: "Financial Reports" },
                  { label: "Inventory Reports", count: 2, color: "bg-orange-50 text-orange-700 border-orange-200",  icon: Package,     cat: "Inventory Reports" },
                  { label: "Audit Logs",        count: 4, color: "bg-red-50 text-red-700 border-red-200",           icon: ShieldAlert, cat: "Audit Logs" },
                ].map((item) => (
                  <button
                    key={item.label}
                    onClick={() => setActiveCategory(item.cat)}
                    className={`flex items-center gap-3 p-3 rounded-xl border ${item.color} transition-all hover:shadow-sm`}
                  >
                    <item.icon className="w-5 h-5 shrink-0" />
                    <div className="text-left">
                      <p className="text-xs font-bold leading-none">{item.count} reports</p>
                      <p className="text-[10px] mt-0.5 opacity-80">{item.label}</p>
                    </div>
                  </button>
                ))}
              </div>
            </div>

          </div>
        </div>
      </div>

      <Toast toast={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}
