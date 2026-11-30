"use client";

import { useState, useMemo } from "react";
import { PAYABLE_PURPOSES, payablePurposeLabel } from "@/constants/payablePurposes";
import {
  BRANCHES, DATE_PRESETS, TECHNIQUES, PROCEDURES, PAYMENT_TYPES,
  PATIENT_STATUSES, REPORTS, CATEGORIES,
} from "./reportsConfig";
import { buildDateRange, downloadReport } from "./reportExport";
import ReportCard from "./ReportCard";
import ReportsSnapshot from "@/components/reports/ReportsSnapshot";
import { ReportsScope, ReportLibrary } from "@/components/reports/ReportsLayout";
import Toast from "./Toast";

export default function AdminReportsPage() {
  const [loadingId, setLoadingId] = useState(null);
  const [toast, setToast] = useState(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [activeCategory, setActiveCategory] = useState("All");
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

  const range = buildDateRange(datePreset, customDates);
  const grouped = useMemo(() => {
    const pinned = visibleReports.filter((r) => favorites.includes(r.id));
    const byCat = CATEGORIES.filter((cat) => cat !== "All")
      .map((cat) => ({ title: cat, items: visibleReports.filter((r) => r.category === cat) }))
      .filter((g) => g.items.length);
    return pinned.length ? [{ title: "Pinned", items: pinned, pinned: true }, ...byCat] : byCat;
  }, [visibleReports, favorites]);

  return (
    <main className="min-w-0 px-4 py-6 sm:px-6 lg:px-8 lg:py-7">
      <div className="max-w-[1500px] space-y-6">
        <ReportsScope
          title="Reports"
          description={`The period at a glance, and ${REPORTS.length} Excel exports for the same period and branch.`}
          branches={BRANCHES}
          branch={filters.branch}
          onBranch={(b) => setFilters((f) => ({ ...f, branch: b }))}
          presets={DATE_PRESETS}
          preset={datePreset}
          onPreset={setDatePreset}
          pendingCustom={pendingCustom}
          setPendingCustom={setPendingCustom}
          customDates={customDates}
          onApplyCustom={applyCustomDates}
        />

        {(datePreset !== "custom" || customDates.from) && (
          <ReportsSnapshot branch={filters.branch} from={range.from} to={range.to} preset={datePreset} />
        )}

        <ReportLibrary
          total={visibleReports.length}
          searchTerm={searchTerm}
          setSearchTerm={setSearchTerm}
          showFilters={showFilters}
          setShowFilters={setShowFilters}
          activeFilterCount={activeFilterCount}
          onReset={clearFilters}
          filterFields={[
            ["status", "Patient status", PATIENT_STATUSES, (s) => s.replace(/_/g, " ").toLowerCase().replace(/^./, (m) => m.toUpperCase())],
            ["technique", "Technique", TECHNIQUES],
            ["procedure", "Procedure", PROCEDURES],
            ["paymentType", "Payment type", PAYMENT_TYPES],
            ["payableType", "Payable type (Payables report)", PAYABLE_PURPOSES.map((p) => ({ value: p, label: payablePurposeLabel(p) }))],
          ]}
          filters={filters}
          setFilters={setFilters}
          categories={CATEGORIES}
          categoryCounts={categoryCounts}
          activeCategory={activeCategory}
          setActiveCategory={setActiveCategory}
          groups={grouped}
          renderReport={(report) => (
            <ReportCard
              key={report.id}
              compact
              report={report}
              filters={filters}
              loadingId={loadingId}
              favorites={favorites}
              onDownload={handleDownload}
              onToggleFavorite={toggleFavorite}
            />
          )}
        />
      </div>

      <Toast toast={toast} onDismiss={() => setToast(null)} />
    </main>
  );
}
