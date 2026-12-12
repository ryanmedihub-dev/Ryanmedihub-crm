"use client";


import { useEffect, useRef, useState } from "react";
import { PATIENT_STATUS } from "@/lib/patientStatus";
import { useSearchParams } from "next/navigation";
import { useSession } from "next-auth/react";
import Link from "next/link";
import { maskPhone } from "@/utils/phoneUtils";
import MultiSelect from "@/components/MultiSelect";
import useCrmData from "@/lib/useCrmData";
import { fetchAllPages } from "@/lib/exportToExcel";
import {
  Filter, X, ChevronRight, ChevronLeft,
  Eye, SquarePen, Search, Calendar,
  Download, Plus, Phone, MapPin, Users, Scissors,
  ChevronUp, ChevronDown, ChevronsUpDown, Loader2,
} from "lucide-react";
import { Button, EmptyState, ErrorState, Skeleton, buttonClass, inputClass } from "@/components/ui";
import { formatDate as fmtDate } from "@/lib/financeUI";
import SmartSelect from "@/components/ui/SmartSelect";

const STATUS_OPTIONS =["NEW","NOT_VISITED","CONSULTED","NOT_CONVERTED","BOOKING_DONE","SURGERY_BOOKED","CLOSED"];

const STATUS_COLORS = Object.fromEntries(Object.entries(PATIENT_STATUS).map(([k, v]) => [k, v.cls]));

const LOCATION_OPTIONS = ["Delhi", "Mumbai", "Hyderabad", "Noida", "Gurgaon"];

const COL_DEFS = {
  visitDate:   { label: "Visit Date",    sortKey: "personal.visitDate" },
  name:        { label: "Name",          sortKey: "personal.name"      },
  phone:       { label: "Phone" },
  branch:      { label: "Branch" },
  technique:   { label: "Technique" },
  package:     { label: "Package", align: "right" },
  received:    { label: "Received", align: "right" },
  pending:     { label: "Pending", align: "right" },
  counsellor:  { label: "Counsellor" },
  surgeryDate: { label: "Surgery Date",  sortKey: "surgery.surgeryDate" },
  reference:   { label: "Reference" },
  status:      { label: "Status" },
};

const fmtRupee = (n) =>
  new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(n || 0);

function DrawerSection({ title, icon, children }) {
  return (
    <div className="rounded-xl border border-gray-200 overflow-hidden">
      <div className="px-4 py-2.5 border-b border-gray-100 flex items-center gap-2">
        <span className="text-gray-400" aria-hidden>{icon}</span>
        <span className="text-sm font-medium text-gray-900">{title}</span>
      </div>
      <div className="p-4 space-y-3">{children}</div>
    </div>
  );
}

function DrawerField({ label, children }) {
  return (
    <div>
      {label && <p className="text-xs font-medium text-gray-600 mb-1.5">{label}</p>}
      {children}
    </div>
  );
}

function DSelect({ value, onChange, options }) {
  return (
    <SmartSelect
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className={inputClass(false)}
    >
      {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
    </SmartSelect>
  );
}

function DDateInput({ value, onChange }) {
  return (
    <div className="relative">
      <Calendar className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 w-4 h-4 pointer-events-none" />
      <input
        type="date"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={inputClass(false, "pl-9")}
      />
    </div>
  );
}

export default function PatientTable({ config = {} }) {
  const {
    basePath       = "/admin/patients",
    title          = "Patients",
    subtitle       = "",
    columns        = ["visitDate","name","phone","branch","status"],
    actions        = ["view"],
    showCsvExport  = false,
    showAddButton  = false,
    addButtonHref  = "",
    defaultPageSize  = 50,
    pageSizeOptions  = [10, 25, 50, 100],
    enableSorting    = true,
    formatCurrency: useCurrency = false,
    filters: filterCfg = {},
    locationOptions = LOCATION_OPTIONS,
    flagMissingConsultForm = false, // red row when no consultation form is uploaded
  } = config;

  const searchParams = useSearchParams();
  const { data: session } = useSession();
  const userRole = session?.user?.role || "";

  const [filterOptions, setFOpts]   = useState({
    counsellors: [], agents: [], techniques: [],
    doctors: [], seniorTechs: [], implanters: [],
    surgeryLocations: [],
  });
const [drawerOpen, setDrawerOpen] = useState(false);
useEffect(() => {
  if (!drawerOpen) return;
  const onKey = (e) => e.key === "Escape" && setDrawerOpen(false);
  window.addEventListener("keydown", onKey);
  return () => window.removeEventListener("keydown", onKey);
}, [drawerOpen]);

  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch]           = useState("");
  const debounceRef = useRef(null);

  const [filters, setFilters] = useState({
    status:          searchParams.get("status")  ? [searchParams.get("status")]  : [],
    branch:          searchParams.get("branch") && searchParams.get("branch") !== "All" ? [searchParams.get("branch")] : [],
    counsellor:      [],
    agent:           [],
    technique:       [],
    surgeryDate:      searchParams.get("surgeryDate") || "",
    surgeryLocations: [],
    dateFrom:         searchParams.get("dateFrom")    || "",
    dateTo:           searchParams.get("dateTo")      || "",
    visited:          searchParams.get("visited")     === "true",
    readyForSurgery:  searchParams.get("readyForSurgery") === "true",
    noConsultForm:    searchParams.get("noConsultForm") === "true",
    doctor:           [],
    seniorTech:       [],
    implanter:        [],
    allTime:          searchParams.get("all") === "1",
  });

  const [sort, setSort]       = useState({ key: "personal.visitDate", dir: "desc" });
  const [page, setPage]       = useState(1);
  const [perPage, setPerPage] = useState(defaultPageSize);

  const handleSearch = (val) => {
    setSearchInput(val);
    clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => { setSearch(val); setPage(1); }, 400);
  };

  useEffect(() => {
    fetch("/api/patients/filter-options")
      .then((r) => r.json())
      .then((data) => {
        if (data.success) {
          setFOpts((prev) => ({
            ...prev,
            counsellors: data.counsellors  || [],
            agents:      data.agents       || [],
            techniques:  data.techniques   || [],
            doctors:     data.doctors      || [],
            seniorTechs: data.seniorTechs  || [],
            implanters:  data.implanters   || [],
            surgeryLocations: data.surgeryLocations || [],
          }));
        }
      })
      .catch(() => {});
  }, []);

  const buildQuery = (overrides = {}) => {
    const p = new URLSearchParams({
      page, limit: perPage,
      sortKey: enableSorting ? sort.key : "personal.visitDate",
      sortDir: enableSorting ? sort.dir : "desc",
      ...overrides,
    });
    if (search)                          p.set("search",          search);
    if (filters.status.length)           p.set("status",          filters.status.join(","));
    if (filters.branch.length)           p.set("branch",          filters.branch.join(","));
    if (filters.counsellor.length)       p.set("counsellor",      filters.counsellor.join(","));
    if (filters.agent.length)            p.set("agent",           filters.agent.join(","));
    if (filters.technique.length)        p.set("technique",       filters.technique.join(","));
    if (filters.surgeryDate)             p.set("surgeryDate",     filters.surgeryDate);
    if (filters.surgeryLocations.length) p.set("surgeryLocations",filters.surgeryLocations.join(","));
    if (filters.dateFrom)                p.set("dateFrom",        filters.dateFrom);
    if (filters.dateTo)                  p.set("dateTo",          filters.dateTo);
    if (filters.visited)                 p.set("visited",         "true");
    if (filters.readyForSurgery)         p.set("readyForSurgery", "true");
    if (filters.noConsultForm)           p.set("noConsultForm",   "true");
    if (filters.doctor.length)           p.set("doctor",          filters.doctor.join(","));
    if (filters.seniorTech.length)       p.set("seniorTech",      filters.seniorTech.join(","));
    if (filters.implanter.length)        p.set("implanter",       filters.implanter.join(","));
    if (filters.allTime)                 p.set("all",             "1");
    return p.toString();
  };

  const listKey = `/api/patients/get-patient?${buildQuery()}`;
  const { data, error, isLoading, isValidating } = useCrmData(listKey);

  const patients   = data?.patients || [];
  const total      = data?.total || 0;
  const dateWindow = data?.dateWindow || null;
  const loading    = isLoading && !data;

  const totalPages = Math.max(1, Math.ceil(total / perPage));
  const startIdx   = (page - 1) * perPage;
  const endIdx     = Math.min(startIdx + perPage, total);

  const applyFilter = (key, val) => { setFilters((f) => ({ ...f, [key]: val })); setPage(1); };

  const clearFilters = () => {
    setFilters({
      status: [], branch: [], counsellor: [], agent: [], technique: [],
      surgeryDate: "", surgeryLocations: [], dateFrom: "", dateTo: "",
      visited: false, readyForSurgery: false, noConsultForm: false,
      doctor: [], seniorTech: [], implanter: [],
      allTime: false,
    });
    setPage(1);
  };

  const toggleSort = (key) => {
    if (!enableSorting) return;
    setSort((s) => s.key === key ? { key, dir: s.dir === "asc" ? "desc" : "asc" } : { key, dir: "asc" });
    setPage(1);
  };

  const [exporting, setExporting] = useState(false);
  const exportCSV = async () => {
    setExporting(true);
    try {
      const { rows: all, truncated } = await fetchAllPages(
        (page, limit) => `/api/patients/get-patient?${buildQuery({ page, limit })}`,
        "patients",
        { limit: 500 },
      );
      if (truncated) {
        alert("Export is incomplete — too many patients match. Narrow the filters and try again.");
      }

      const headers = ["Name","Phone","Address","Branch","Visit Date","Status","Package","Received","Pending","Counsellor","Technique","Ready","Surgery Date","Reference"];
      const rows = all.map((pt) => [
        pt.personal?.name || "", maskPhone(pt.personal?.phone, userRole), pt.personal?.address || "",
        pt.personal?.branch || "",
        fmtDate(pt.personal?.visitDate), pt.ops?.status || "",
        pt.counselling?.finlpackage || pt.personal?.packageQuoted || 0,
        pt.payments?.amountReceived || 0, pt.payments?.pendingAmount || 0,
        pt.counselling?.counsellor?.name || "",
        pt.counselling?.techniqueSuggested || pt.surgery?.technique || "",
        pt.counselling?.readyForSurgery ? "Yes" : "No",
        fmtDate(pt.surgery?.surgeryDate),
        pt.personal?.reference?.name || "",
      ]);
      const csv = [headers, ...rows].map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(",")).join("\n");
      const a = Object.assign(document.createElement("a"), {
        href: URL.createObjectURL(new Blob([csv], { type: "text/csv" })),
        download: `patients-${new Date().toISOString().slice(0,10)}.csv`,
      });
      a.click();
    } catch (e) {
      alert(e.message || "Export failed");
    } finally {
      setExporting(false);
    }
  };

  const chips = [
    filters.status.length     > 0 && { k: "status",          label: `Status: ${filters.status.map(s => s.replace(/_/g," ")).join(", ")}` },
    filters.branch.length     > 0 && { k: "branch",          label: `Branch: ${filters.branch.join(", ")}` },
    filters.counsellor.length > 0 && { k: "counsellor",      label: `Counsellor: ${filters.counsellor.join(", ")}` },
    filters.agent.length      > 0 && { k: "agent",           label: `Ref: ${filters.agent.join(", ")}` },
    filters.technique.length  > 0 && { k: "technique",       label: `Technique: ${filters.technique.join(", ")}` },
    filters.surgeryDate            && { k: "surgeryDate",     label: `Surgery: ${fmtDate(filters.surgeryDate)}` },
    filters.surgeryLocations.length > 0 && { k: "surgeryLocations", label: `Location: ${filters.surgeryLocations.join(", ")}` },
    filters.dateFrom               && { k: "dateFrom",        label: `From: ${fmtDate(filters.dateFrom)}` },
    filters.dateTo                 && { k: "dateTo",          label: `To: ${fmtDate(filters.dateTo)}` },
    filters.visited                && { k: "visited",         label: "Visited Only" },
    filters.readyForSurgery        && { k: "readyForSurgery", label: "Ready for Surgery" },
    filters.noConsultForm          && { k: "noConsultForm",   label: "Consult Form Missing" },
    filters.doctor.length     > 0 && { k: "doctor",          label: `Doctor: ${filters.doctor.join(", ")}` },
    filters.seniorTech.length > 0 && { k: "seniorTech",      label: `Sr Tech: ${filters.seniorTech.join(", ")}` },
    filters.implanter.length  > 0 && { k: "implanter",       label: `Implanter: ${filters.implanter.join(", ")}` },
    filters.allTime                && { k: "allTime",         label: "All Time" },
  ].filter(Boolean);

  const removeChip = (k) => {
    if (k === "visited" || k === "readyForSurgery" || k === "noConsultForm" || k === "allTime") applyFilter(k, false);
    else if (k === "surgeryDate" || k === "dateFrom" || k === "dateTo") applyFilter(k, "");
    else applyFilter(k, []);
  };

  const showDefaultWindowNotice = dateWindow?.isDefault && !filters.allTime;

  // 120000 → 1,20,000; leaves non-numeric values as they are.
  const fmtGrouped = (v) => (!v ? "—" : Number.isFinite(Number(v)) ? Number(v).toLocaleString("en-IN") : v);

  const cellContent = (col, pt) => {
    switch (col) {
      case "visitDate":
        return <span className="text-sm text-gray-500 whitespace-nowrap">{fmtDate(pt.personal?.visitDate)}</span>;
      case "name":
        return <span className="text-sm font-medium text-gray-900 whitespace-nowrap">{pt.personal?.name || "Unknown"}</span>;
      case "phone":
        return (
          <span className="text-sm text-gray-600 whitespace-nowrap tabular-nums">
            {maskPhone(pt.personal?.phone, userRole)}
          </span>
        );
      case "branch":
        return (
          <span className="text-sm text-gray-600 whitespace-nowrap">
            {pt.personal?.branch || "—"}
          </span>
        );
      case "technique":
        return <span className="text-sm text-gray-600 whitespace-nowrap">{pt.counselling?.techniqueSuggested || pt.personal?.techniqueQuoted || "—"}</span>;
      case "package": {
        const val = pt.counselling?.finlpackage || pt.personal?.packageQuoted;
        return <span className="block text-right text-sm text-gray-900 whitespace-nowrap tabular-nums">{useCurrency ? fmtRupee(val) : fmtGrouped(val)}</span>;
      }
      case "received": {
        const val = pt.payments?.amountReceived;
        return <span className={`block text-right text-sm whitespace-nowrap tabular-nums ${useCurrency ? "text-emerald-700" : "text-gray-700"}`}>{useCurrency ? fmtRupee(val) : fmtGrouped(val)}</span>;
      }
      case "pending": {
        const val = pt.payments?.pendingAmount;
        return <span className={`block text-right text-sm whitespace-nowrap tabular-nums ${useCurrency ? "text-amber-700" : "text-gray-700"}`}>{useCurrency ? fmtRupee(val) : fmtGrouped(val)}</span>;
      }
      case "counsellor":
        return <span className="text-sm text-gray-600 whitespace-nowrap">{pt.counselling?.counsellor?.name || "—"}</span>;
      case "surgeryDate":
        return <span className="text-sm text-gray-500 whitespace-nowrap">{fmtDate(pt.surgery?.surgeryDate)}</span>;
      case "reference":
        return <span className="text-sm text-gray-600 whitespace-nowrap">{pt.personal?.reference?.name || "—"}</span>;
      case "status":
        return (
          <span className={`inline-flex items-center h-5 px-2 rounded-md text-xs font-medium whitespace-nowrap ${STATUS_COLORS[pt?.ops?.status] || "bg-gray-100 text-gray-700"}`}>
            {(() => { const t = (pt?.ops?.status || "NEW").replace(/_/g, " ").toLowerCase(); return t.charAt(0).toUpperCase() + t.slice(1); })()}
          </span>
        );
      default:
        return null;
    }
  };

  if (error) return (
    <main className="flex-1 min-w-0 flex items-center justify-center bg-gray-50">
      <ErrorState title="Couldn't load patients" description={error.message || "Please refresh and try again."} />
    </main>
  );

  return (
    <main className="flex-1 flex flex-col overflow-hidden min-w-0">

      <div className="px-4 sm:px-6 lg:px-8 pt-6 lg:pt-7 pb-4 flex items-end justify-between gap-4 shrink-0">
        <div className="min-w-0">
          <h1 className="text-xl font-semibold tracking-tight text-gray-900 leading-tight">{title}</h1>
          {subtitle && <p className="mt-1 text-sm text-gray-500">{subtitle}</p>}
        </div>
        {showAddButton && addButtonHref && (
          <Link
            href={addButtonHref}
            className={buttonClass("primary", "md", "shrink-0")}
          >
            <Plus className="w-4 h-4" aria-hidden />
            New Patient
          </Link>
        )}
      </div>

      <div className="px-4 sm:px-6 lg:px-8 pb-3 flex flex-wrap items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={() => setDrawerOpen(true)}
          aria-expanded={drawerOpen}
          className={buttonClass("secondary", "sm")}
        >
          <Filter className="w-4 h-4" aria-hidden />
          Filters
          {chips.length > 0 && (
            <span className="min-w-5 h-5 px-1.5 flex items-center justify-center rounded-full bg-indigo-600 text-white text-[11px] font-semibold tabular-nums">
              {chips.length}
            </span>
          )}
        </button>

        {showDefaultWindowNotice && (
          <span className="inline-flex items-center gap-2 h-8 px-2.5 rounded-lg bg-white text-gray-600 text-xs font-medium border border-gray-200">
            <Calendar className="w-3.5 h-3.5 text-gray-400" aria-hidden />
            This month
            <button
              onClick={() => applyFilter("allTime", true)}
              className="font-medium text-indigo-600 hover:text-indigo-800 transition-colors"
            >
              Show all time
            </button>
          </span>
        )}

        {chips.map((chip) => (
          <button
            key={chip.k}
            type="button"
            onClick={() => removeChip(chip.k)}
            aria-label={`Remove filter ${chip.label}`}
            className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg bg-white border border-gray-200 text-gray-700 text-xs font-medium hover:border-gray-300 transition-colors"
          >
            {chip.label} <X className="w-3 h-3 text-gray-500" aria-hidden />
          </button>
        ))}
        {chips.length > 0 && (
          <button
            type="button"
            onClick={clearFilters}
            className="inline-flex items-center h-7 px-2 rounded-md text-xs font-medium text-gray-500 hover:text-gray-900 hover:bg-gray-100 transition-colors"
          >
            Clear all
          </button>
        )}

        <div className="flex-1" />

        <div className="relative w-full sm:w-64">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 w-4 h-4 pointer-events-none" aria-hidden />
          <input
            type="search"
            aria-label="Search patients"
            placeholder="Search name, phone…"
            value={searchInput}
            onChange={(e) => handleSearch(e.target.value)}
            className={inputClass(false, "h-8 pl-9")}
          />
        </div>

        {showCsvExport && (
          <button
            onClick={exportCSV}
            disabled={exporting}
            type="button"
            className={buttonClass("secondary", "sm")}
            title="Export CSV"
          >
            {exporting ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden /> : <Download className="w-4 h-4" aria-hidden />}
            <span className="hidden sm:inline">{exporting ? "Exporting…" : "Export"}</span>
          </button>
        )}
      </div>

      <div className="flex-1 overflow-auto px-4 sm:px-6 lg:px-8 pb-6">
        <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">

          {loading ? (
            <div className="divide-y divide-gray-100" aria-busy="true" aria-label="Loading patients">
              <div className="h-9 bg-gray-50" />
              {Array.from({ length: 8 }, (_, i) => (
                <div key={i} className="flex items-center gap-6 px-4 h-11">
                  <Skeleton className="h-3.5 w-20" />
                  <Skeleton className="h-3.5 w-36" />
                  <Skeleton className="h-3.5 w-28" />
                  <Skeleton className="h-3.5 w-16 ml-auto" />
                </div>
              ))}
            </div>
          ) : (
            <div
              className={`relative overflow-x-auto transition-opacity duration-150 ${
                isValidating ? "opacity-60" : "opacity-100"
              }`}
            >
              <table className="min-w-full text-sm">
                <thead>
                  <tr className="bg-gray-50/80 border-b border-gray-200">
                    {columns.map((col) => {
                      const def     = COL_DEFS[col] || { label: col };
                      const sortable = enableSorting && !!def.sortKey;
                      const active   = sortable && sort.key === def.sortKey;
                      return (
                        <th
                          key={col}
                          scope="col"
                          aria-sort={active ? (sort.dir === "asc" ? "ascending" : "descending") : undefined}
                          className={`px-4 h-9 text-xs font-medium text-gray-500 whitespace-nowrap ${def.align === "right" ? "text-right" : "text-left"}`}
                        >
                          {sortable ? (
                            <button
                              type="button"
                              onClick={() => toggleSort(def.sortKey)}
                              className={`group inline-flex items-center gap-1 -mx-1 px-1 rounded hover:text-gray-900 ${active ? "text-gray-900" : ""}`}
                            >
                              {def.label}
                              {active ? (
                                sort.dir === "asc" ? <ChevronUp className="w-3.5 h-3.5" aria-hidden /> : <ChevronDown className="w-3.5 h-3.5" aria-hidden />
                              ) : (
                                <ChevronsUpDown className="w-3.5 h-3.5 text-gray-300 group-hover:text-gray-400" aria-hidden />
                              )}
                            </button>
                          ) : (
                            def.label
                          )}
                        </th>
                      );
                    })}
                    <th scope="col" className="px-4 h-9 text-right text-xs font-medium text-gray-500">
                      <span className="sr-only">Actions</span>
                    </th>
                  </tr>
                </thead>

                <tbody className="divide-y divide-gray-100">
                  {patients.length === 0 ? (
                    <tr>
                      <td colSpan={columns.length + 1}>
                        <EmptyState
                          icon={Search}
                          title="No patients found"
                          description={chips.length || searchInput ? "Try a different search or clear some filters." : "Patients will appear here once they're added."}
                          action={chips.length > 0 ? <Button size="sm" onClick={clearFilters}>Clear filters</Button> : null}
                        />
                      </td>
                    </tr>
                  ) : patients.map((pt) => {
                    const noConsultForm = flagMissingConsultForm && !pt.documents?.consultForm?.some(Boolean);
                    return (
                    <tr
                      key={pt._id}
                      title={noConsultForm ? "Consultation form missing" : undefined}
                      className={noConsultForm ? "bg-rose-50 hover:bg-rose-100/70 transition-colors" : "hover:bg-gray-50/70 transition-colors"}
                    >
                      {columns.map((col, i) => (
                        <td key={col} className={`px-4 py-2${noConsultForm && i === 0 ? " border-l-4 border-rose-500" : ""}`}>
                          {cellContent(col, pt)}
                          {noConsultForm && i === 0 && <span className="sr-only"> (consultation form missing)</span>}
                        </td>
                      ))}
                      <td className="px-4 py-2">
                        <div className="flex items-center justify-end gap-1">
                          {actions.includes("view") && (
                            <button
                              type="button"
                              onClick={() => window.open(`${basePath}/${pt._id}`, "_blank", "noopener,noreferrer")}
                              aria-label={`View ${pt.personal?.name || "patient"} (opens in new tab)`}
                              className={buttonClass("ghost", "sm", "h-7 px-2")}
                            >
                              <Eye className="w-3.5 h-3.5" aria-hidden /> View
                            </button>
                          )}
                          {actions.includes("edit") && (
                            <Link
                              href={`${basePath}/edit/${pt._id}`}
                              aria-label={`Edit ${pt.personal?.name || "patient"}`}
                              className={buttonClass("ghost", "sm", "h-7 px-2")}
                            >
                              <SquarePen className="w-3.5 h-3.5" aria-hidden /> Edit
                            </Link>
                          )}
                        </div>
                      </td>
                    </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          <div className="flex flex-col sm:flex-row items-center justify-between gap-3 px-4 py-2.5 border-t border-gray-200">
            <div className="flex items-center gap-2">
              <label htmlFor="pt-per-page" className="hidden sm:inline text-xs text-gray-500 whitespace-nowrap">Rows per page</label>
              <SmartSelect
                id="pt-per-page"
                aria-label="Rows per page"
                value={perPage}
                onChange={(e) => { setPerPage(Number(e.target.value)); setPage(1); }}
                className={inputClass(false, "h-8 w-auto pr-7")}
              >
                {pageSizeOptions.map((n) => <option key={n} value={n}>{n}</option>)}
              </SmartSelect>
            </div>
            <div className="flex items-center gap-3">
              <p className="text-xs text-gray-500 tabular-nums">
                {total === 0 ? 0 : startIdx + 1}–{endIdx} of{" "}
                <span className="font-semibold text-gray-700">{total}</span>
              </p>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  disabled={page <= 1}
                  aria-label="Previous page"
                  className={buttonClass("secondary", "icon-sm")}
                >
                  <ChevronLeft className="w-4 h-4 text-gray-600" />
                </button>
                <span className="text-xs text-gray-600 min-w-14 text-center font-medium tabular-nums">{page} / {totalPages}</span>
                <button
                  type="button"
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  disabled={page >= totalPages}
                  aria-label="Next page"
                  className={buttonClass("secondary", "icon-sm")}
                >
                  <ChevronRight className="w-4 h-4 text-gray-600" />
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {drawerOpen && (
        <div className="fixed inset-0 z-50" role="dialog" aria-modal="true" aria-labelledby="pt-filters-title">
          <div className="absolute inset-0 bg-gray-950/40 overlay-in" onClick={() => setDrawerOpen(false)} />
          <div className="drawer-in absolute right-0 top-0 h-full w-full max-w-md bg-white shadow-2xl flex flex-col">

            <div className="px-5 py-4 border-b border-gray-200 flex items-center justify-between shrink-0">
              <div>
                <h3 id="pt-filters-title" className="text-base font-semibold text-gray-900">Filters</h3>
                <p className="text-xs text-gray-500 mt-0.5">Refine your patient list</p>
              </div>
              <button type="button" onClick={() => setDrawerOpen(false)} aria-label="Close filters" className="p-2 rounded-lg hover:bg-gray-100 transition-colors">
                <X className="w-5 h-5 text-gray-500" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-4">

              <DrawerSection title="Basic" icon={<Filter className="w-4 h-4" />}>
                <DrawerField label="Status">
                  <MultiSelect
                    values={filters.status}
                    onChange={(v) => applyFilter("status", v)}
                    placeholder="All Statuses"
                    options={STATUS_OPTIONS.map((s) => ({ label: s.replace(/_/g, " "), value: s }))}
                  />
                </DrawerField>
                <DrawerField label="Branch">
                  <MultiSelect
                    values={filters.branch}
                    onChange={(v) => applyFilter("branch", v)}
                    placeholder="All Branches"
                    options={locationOptions.map((l) => ({ label: l, value: l }))}
                  />
                </DrawerField>
                <div className="grid grid-cols-2 gap-3">
                  <DrawerField label="Date From">
                    <DDateInput value={filters.dateFrom} onChange={(v) => applyFilter("dateFrom", v)} />
                  </DrawerField>
                  <DrawerField label="Date To">
                    <DDateInput value={filters.dateTo} onChange={(v) => applyFilter("dateTo", v)} />
                  </DrawerField>
                </div>
              </DrawerSection>

              <DrawerSection title="Staff & Team" icon={<Users className="w-4 h-4" />}>
                <DrawerField label="Counsellor">
                  <MultiSelect
                    values={filters.counsellor}
                    onChange={(v) => applyFilter("counsellor", v)}
                    placeholder="All Counsellors"
                    options={filterOptions.counsellors.map((c) => ({ label: c.name, value: String(c._id) }))}
                  />
                </DrawerField>
                <DrawerField label="Reference (Agent)">
                  <MultiSelect
                    values={filters.agent}
                    onChange={(v) => applyFilter("agent", v)}
                    placeholder="All References"
                    options={filterOptions.agents.map((a) => ({ label: a.name, value: String(a._id) }))}
                  />
                </DrawerField>
                {(filterCfg.showDoctor || filterCfg.showSeniorTech) && (
                  <div className="grid grid-cols-2 gap-3">
                    {filterCfg.showDoctor && (
                      <DrawerField label="Doctor">
                        <MultiSelect
                          values={filters.doctor}
                          onChange={(v) => applyFilter("doctor", v)}
                          placeholder="All Doctors"
                          options={filterOptions.doctors.map((d) => ({ label: d.name, value: String(d._id) }))}
                        />
                      </DrawerField>
                    )}
                    {filterCfg.showSeniorTech && (
                      <DrawerField label="Senior Tech">
                        <MultiSelect
                          values={filters.seniorTech}
                          onChange={(v) => applyFilter("seniorTech", v)}
                          placeholder="All Techs"
                          options={filterOptions.seniorTechs.map((t) => ({ label: t.name, value: String(t._id) }))}
                        />
                      </DrawerField>
                    )}
                  </div>
                )}
                {filterCfg.showImplanter && (
                  <DrawerField label="Implanter">
                    <MultiSelect
                      values={filters.implanter}
                      onChange={(v) => applyFilter("implanter", v)}
                      placeholder="All Implanters"
                      options={filterOptions.implanters.map((i) => ({ label: i.name, value: String(i._id) }))}
                    />
                  </DrawerField>
                )}
              </DrawerSection>

              <DrawerSection title="Surgery Details" icon={<Scissors className="w-4 h-4" />}>
                <DrawerField label="Technique">
                  <MultiSelect
                    values={filters.technique}
                    onChange={(v) => applyFilter("technique", v)}
                    placeholder="All Techniques"
                    options={filterOptions.techniques.map((t) => ({ label: t, value: t }))}
                  />
                </DrawerField>
                {filterCfg.showSurgeryDate && (
                  <DrawerField label="Surgery Date">
                    <DDateInput value={filters.surgeryDate} onChange={(v) => applyFilter("surgeryDate", v)} />
                  </DrawerField>
                )}
                {filterCfg.showSurgeryLocation && filterOptions.surgeryLocations.length > 0 && (
                  <DrawerField label="Surgery Location">
                    <div className="space-y-1.5 max-h-40 overflow-y-auto border border-gray-200 rounded-lg p-2">
                      {filterOptions.surgeryLocations.map((loc) => (
                        <label key={loc} className="flex items-center gap-2.5 px-2 py-1.5 rounded-md hover:bg-gray-50 cursor-pointer transition-colors">
                          <input
                            type="checkbox"
                            checked={filters.surgeryLocations.includes(loc)}
                            onChange={(e) => {
                              const next = e.target.checked
                                ? [...filters.surgeryLocations, loc]
                                : filters.surgeryLocations.filter((l) => l !== loc);
                              applyFilter("surgeryLocations", next);
                            }}
                            className="rounded border-gray-200 text-indigo-600 focus:ring-indigo-500/15"
                          />
                          <span className="text-sm text-gray-700">{loc}</span>
                        </label>
                      ))}
                    </div>
                    {filters.surgeryLocations.length > 0 && (
                      <button onClick={() => applyFilter("surgeryLocations", [])} className="mt-1.5 text-xs text-red-500 hover:text-red-600 transition-colors">
                        Clear selection
                      </button>
                    )}
                  </DrawerField>
                )}
                {(filterCfg.showVisited || filterCfg.showReadyForSurgery || flagMissingConsultForm) && (
                  <div className="space-y-2 pt-1">
                    {filterCfg.showVisited && (
                      <label className="flex items-center gap-3 px-3 py-2.5 rounded-lg border border-gray-200 hover:bg-gray-50 cursor-pointer transition-colors">
                        <input
                          type="checkbox"
                          checked={filters.visited}
                          onChange={(e) => applyFilter("visited", e.target.checked)}
                          className="rounded border-gray-200 text-indigo-600 focus:ring-indigo-500/15"
                        />
                        <span className="text-sm font-medium text-gray-700">Visited Patients Only</span>
                      </label>
                    )}
                    {filterCfg.showReadyForSurgery && (
                      <label className="flex items-center gap-3 px-3 py-2.5 rounded-lg border border-gray-200 hover:bg-gray-50 cursor-pointer transition-colors">
                        <input
                          type="checkbox"
                          checked={filters.readyForSurgery}
                          onChange={(e) => applyFilter("readyForSurgery", e.target.checked)}
                          className="rounded border-gray-200 text-indigo-600 focus:ring-indigo-500/15"
                        />
                        <span className="text-sm font-medium text-gray-700">Ready for Surgery Only</span>
                      </label>
                    )}
                    {flagMissingConsultForm && (
                      <label className="flex items-center gap-3 px-3 py-2.5 rounded-lg border border-gray-200 hover:bg-gray-50 cursor-pointer transition-colors">
                        <input
                          type="checkbox"
                          checked={filters.noConsultForm}
                          onChange={(e) => applyFilter("noConsultForm", e.target.checked)}
                          className="rounded border-gray-200 text-indigo-600 focus:ring-indigo-500/15"
                        />
                        <span className="text-sm font-medium text-gray-700">Consult Form Missing Only</span>
                      </label>
                    )}
                  </div>
                )}
              </DrawerSection>
            </div>

            <div className="px-5 py-3.5 border-t border-gray-200 flex gap-2 shrink-0">
              <button
                onClick={() => { clearFilters(); setDrawerOpen(false); }}
                className={buttonClass("secondary", "lg", "flex-1 justify-center")}
              >
                Reset All
              </button>
              <button
                onClick={() => setDrawerOpen(false)}
                className={buttonClass("primary", "lg", "flex-1 justify-center")}
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
