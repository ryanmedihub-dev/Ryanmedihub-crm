"use client";

import { Fragment, useCallback, useEffect, useState } from "react";
import SuperAdminSidebar from "@/components/Sidebars/SuperAdminSidebar";
import SearchableMultiSelect from "@/components/SearchableMultiSelect";
import useBooksBranches from "@/lib/useBooksBranches";
import { ALL_STATUSES, FOCUS_STATUSES, ISSUE_SECTIONS } from "@/lib/entryAudit";
import { exportWorkbook, fetchAllPages, filterProvenanceRows } from "@/lib/exportToExcel";
import { Badge, Button, EmptyState, ErrorState, Pagination, Skeleton, buttonClass, inputClass, table } from "@/components/ui";
import {
  AlertTriangle,
  AlertOctagon,
  Building2,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ClipboardList,
  Download,
  Eye,
  FileWarning,
  Info,
  Loader2,
  MapPin,
  Pencil,
  RefreshCw,
  Search,
  SlidersHorizontal,
  X,
} from "lucide-react";
import SmartSelect from "@/components/ui/SmartSelect";

const PRIORITY_META = {
  high: {
    label: "High",
    caption: "Urgent correction",
    bar: "bg-red-500",
    chip: "bg-red-100 text-red-700 border-red-200",
    soft: "bg-red-50 border-red-200",
    text: "text-red-700",
    icon: AlertOctagon,
  },
  medium: {
    label: "Medium",
    caption: "Incomplete details",
    bar: "bg-amber-500",
    chip: "bg-amber-100 text-amber-700 border-amber-200",
    soft: "bg-amber-50 border-amber-200",
    text: "text-amber-700",
    icon: AlertTriangle,
  },
  low: {
    label: "Low",
    caption: "Optional fields missing",
    bar: "bg-slate-400",
    chip: "bg-slate-100 text-slate-700 border-slate-200",
    soft: "bg-slate-50 border-slate-200",
    text: "text-slate-600",
    icon: Info,
  },
  clean: {
    label: "Clean",
    caption: "Fully compliant",
    bar: "bg-emerald-500",
    chip: "bg-emerald-100 text-emerald-700 border-emerald-200",
    soft: "bg-emerald-50 border-emerald-200",
    text: "text-emerald-700",
    icon: CheckCircle2,
  },
};

const TYPE_META = {
  missing: { label: "Empty field", chip: "bg-amber-50 text-amber-700 border-amber-200" },
  format: { label: "Wrong format", chip: "bg-red-50 text-red-700 border-red-200" },
  invalid: { label: "Wrong entry", chip: "bg-red-50 text-red-700 border-red-200" },
};

const STATUS_CHIP = {
  CLOSED: "bg-emerald-50 text-emerald-700 border-emerald-200",
  SURGERY_BOOKED: "bg-blue-50 text-blue-700 border-blue-200",
  BOOKING_DONE: "bg-indigo-50 text-indigo-700 border-indigo-200",
  CONSULTED: "bg-purple-50 text-purple-700 border-purple-200",
  NOT_CONVERTED: "bg-orange-50 text-orange-700 border-orange-200",
  NOT_VISITED: "bg-slate-50 text-slate-600 border-slate-200",
  NEW: "bg-sky-50 text-sky-700 border-sky-200",
};

const DATE_FIELDS = [
  { value: "visitDate", label: "Visit Date" },
  { value: "surgeryDate", label: "Surgery Date" },
  { value: "createdAt", label: "Entry Created" },
];

const SORTS = [
  { value: "priority", label: "Priority (highest first)" },
  { value: "issues", label: "Most issues" },
  { value: "newest", label: "Newest" },
  { value: "oldest", label: "Oldest" },
  { value: "name", label: "Patient name" },
  { value: "status", label: "Status" },
];

const statusLabel = (s = "") => s.replace(/_/g, " ").toLowerCase().replace(/^./, (m) => m.toUpperCase());
const opts = (arr) => arr.map((v) => ({ value: v, label: v.replace(/_/g, " ") }));

const fmtDate = (d) =>
  d
    ? new Date(d).toLocaleDateString("en-IN", {
        day: "2-digit", month: "short", year: "numeric", timeZone: "Asia/Kolkata",
      })
    : "—";

const INITIAL = {
  branches: [],
  statuses: FOCUS_STATUSES,
  priority: [],
  sections: [],
  types: [],
  search: "",
  dateField: "visitDate",
  dateFrom: "",
  dateTo: "",
  sort: "priority",
  limit: 50,
};

/* ── Priority bar ──────────────────────────────────────────────────────────── */

function PriorityBar({ counts, priority }) {
  const total = counts.high + counts.medium + counts.low || 1;
  const meta = PRIORITY_META[priority || "clean"];
  const Icon = meta.icon;

  return (
    <div className="min-w-[150px]">
      <div className="flex items-center gap-1.5 mb-1.5">
        <Icon className={`w-3.5 h-3.5 ${meta.text}`} />
        <span className={`text-xs font-medium ${meta.text}`}>
          {meta.label}
        </span>
        <span className="text-[11px] text-slate-400 font-medium">
          {counts.high + counts.medium + counts.low} issue
          {counts.high + counts.medium + counts.low === 1 ? "" : "s"}
        </span>
      </div>
      <div className="flex h-1.5 w-full gap-px overflow-hidden rounded-full bg-gray-100">
        {["high", "medium", "low"].map((s) =>
          counts[s] ? (
            <div
              key={s}
              className={PRIORITY_META[s].bar}
              style={{ width: `${(counts[s] / total) * 100}%` }}
              title={`${counts[s]} ${PRIORITY_META[s].label.toLowerCase()}`}
            />
          ) : null
        )}
        {!counts.high && !counts.medium && !counts.low && (
          <div className="bg-emerald-500 w-full" />
        )}
      </div>
      <div className="flex gap-2 mt-1 text-[11px] text-gray-500 tabular-nums">
        {counts.high > 0 && <span>{counts.high} high</span>}
        {counts.medium > 0 && <span>{counts.medium} med</span>}
        {counts.low > 0 && <span className="text-slate-500">{counts.low} low</span>}
      </div>
    </div>
  );
}

/* ── Issue list for an expanded row ────────────────────────────────────────── */

function IssueDetails({ row }) {
  const alerts = row.issues.filter((i) => i.type !== "missing");
  const bySection = row.issues
    .filter((i) => i.type === "missing")
    .reduce((acc, i) => {
      (acc[i.section] = acc[i.section] || []).push(i);
      return acc;
    }, {});

  return (
    <div className="px-5 py-4 bg-gray-50/70 border-t border-gray-100 space-y-4">
      {alerts.length > 0 && (
        <div>
          <p className="flex items-center gap-2 text-[13px] font-semibold text-red-700 mb-2">
            <FileWarning className="w-4 h-4" aria-hidden />
            Wrong entry or wrong file format
          </p>
          <ul className="space-y-2">
            {alerts.map((i, idx) => (
              <li key={idx} className="flex items-start gap-2.5">
                <span className={`mt-1.5 w-1.5 h-1.5 shrink-0 rounded-full ${PRIORITY_META[i.severity].bar}`} aria-hidden />
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-800">{i.label}</p>
                  {i.detail && <p className="text-xs text-slate-600 mt-0.5">{i.detail}</p>}
                  <p className="text-[11px] text-slate-400 font-mono mt-0.5">{i.field}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      {Object.keys(bySection).length > 0 && (
        <div>
          <p className="flex items-center gap-2 text-[13px] font-semibold text-gray-700 mb-2">
            <ClipboardList className="w-4 h-4" aria-hidden />
            Missing for status “{statusLabel(row.status)}”
          </p>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {Object.entries(bySection).map(([section, items]) => (
              <div key={section} className="rounded-lg border border-gray-200 bg-white p-3">
                <p className="text-xs font-medium text-gray-500 mb-2">
                  {section}
                </p>
                <ul className="space-y-1.5">
                  {items.map((i, idx) => (
                    <li key={idx} className="flex items-center gap-2">
                      <span className={`w-1.5 h-1.5 rounded-full ${PRIORITY_META[i.severity].bar}`} />
                      <span className="text-[13px] text-slate-700">{i.label}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="flex gap-2 pt-1">
        <Button size="sm" href={`/admin/patients/${row._id}`} icon={Eye}>View record</Button>
        <Button size="sm" variant="primary" href={`/admin/patients/edit/${row._id}`} icon={Pencil}>Fix entry</Button>
      </div>
    </div>
  );
}

/* ── Page ──────────────────────────────────────────────────────────────────── */

export default function EntriesReportPage() {
  const booksBranches = useBooksBranches(); // finance filter: active books' branches only
  const [filters, setFilters] = useState(INITIAL);
  const [applied, setApplied] = useState(INITIAL);
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");
  const [open, setOpen] = useState({});
  const [exporting, setExporting] = useState(false);
  const [showFilters, setShowFilters] = useState(true);

  const buildQuery = useCallback(
    (f, p, limit = f.limit) => {
      const q = new URLSearchParams({
        page: String(p),
        limit: String(limit),
        sort: f.sort,
        dateField: f.dateField,
      });
      if (f.branches.length) q.set("branches", f.branches.join(","));
      if (f.statuses.length) q.set("statuses", f.statuses.join(","));
      if (f.priority.length) q.set("priority", f.priority.join(","));
      if (f.sections.length) q.set("sections", f.sections.join(","));
      if (f.types.length) q.set("types", f.types.join(","));
      if (f.search.trim()) q.set("search", f.search.trim());
      if (f.dateFrom) q.set("dateFrom", f.dateFrom);
      if (f.dateTo) q.set("dateTo", f.dateTo);
      return `/api/super-admin/entries-report?${q.toString()}`;
    },
    []
  );

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setErr("");
    fetch(buildQuery(applied, page))
      .then((r) => r.json())
      .then((json) => {
        if (cancelled) return;
        if (!json.success) throw new Error(json.error || json.message || "Failed to load");
        setData(json);
      })
      .catch((e) => !cancelled && setErr(e.message))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [applied, page, buildQuery]);

  const apply = () => {
    setPage(1);
    setOpen({});
    setApplied(filters);
  };

  const reset = () => {
    setFilters(INITIAL);
    setApplied(INITIAL);
    setPage(1);
    setOpen({});
  };

  const togglePriority = (p) =>
    setFilters((f) => ({
      ...f,
      priority: f.priority.includes(p) ? f.priority.filter((x) => x !== p) : [...f.priority, p],
    }));

  const toggleType = (t) =>
    setFilters((f) => ({
      ...f,
      types: f.types.includes(t) ? f.types.filter((x) => x !== t) : [...f.types, t],
    }));

  const exportExcel = async () => {
    setExporting(true);
    try {
      const { rows, truncated } = await fetchAllPages(
        (p, lim) => buildQuery(applied, p, lim),
        "rows",
        { limit: 500, maxPages: 20 }
      );
      const flat = rows.flatMap((r) =>
        r.issues.map((i) => ({
          Patient: r.name,
          Phone: r.phone,
          Branch: r.branch,
          Status: r.status,
          Priority: r.priority,
          "Visit Date": r.visitDate ? new Date(r.visitDate) : "",
          "Surgery Date": r.surgeryDate ? new Date(r.surgeryDate) : "",
          Section: i.section,
          "Issue Type": TYPE_META[i.type]?.label || i.type,
          Severity: i.severity,
          Issue: i.label,
          Detail: i.detail || "",
          Field: i.field,
        }))
      );
      await exportWorkbook({
        filename: `entries-report-${new Date().toISOString().slice(0, 10)}.xlsx`,
        sheets: [
          { name: "Entry Issues", rows: flat.length ? flat : [{ Note: "No issues found" }] },
          {
            name: "Summary",
            rows: [
              ...filterProvenanceRows({
                branch: applied.branches.join(", "),
                dateFrom: applied.dateFrom,
                dateTo: applied.dateTo,
              }),
              { Field: "Statuses", Value: applied.statuses.join(", ") || "All" },
              { Field: "High priority patients", Value: summary?.high ?? 0 },
              { Field: "Medium priority patients", Value: summary?.medium ?? 0 },
              { Field: "Low priority patients", Value: summary?.low ?? 0 },
              { Field: "Clean patients", Value: summary?.clean ?? 0 },
              { Field: "Patients scanned", Value: summary?.scanned ?? 0 },
              { Field: "Patients exported", Value: rows.length },
              { Field: "Issue rows exported", Value: flat.length },
              ...(truncated
                ? [{ Field: "Note", Value: "Export capped at 10,000 patients - narrow the filters for the rest" }]
                : []),
            ],
          },
        ],
      });
    } catch (e) {
      setErr(e.message);
    } finally {
      setExporting(false);
    }
  };

  const summary = data?.summary;
  const rows = data?.rows || [];
  const scanned = summary?.scanned || 0;
  const pct = (n) => (scanned ? Math.round((n / scanned) * 1000) / 10 : 0);
  const firstLoad = loading && !data;
  const topIssues = data?.topIssues || [];
  const topMax = Math.max(1, ...topIssues.map((t) => t.count));
  const dirty = JSON.stringify(filters) !== JSON.stringify(applied);

  const setPriorityApplied = (key) => {
    const next = applied.priority.includes(key) ? applied.priority.filter((x) => x !== key) : [...applied.priority, key];
    setFilters((f) => ({ ...f, priority: next }));
    setApplied((a) => ({ ...a, priority: next }));
    setPage(1);
  };

  return (
    <div className="flex min-h-screen">
      <SuperAdminSidebar />

      <main className="flex-1 min-w-0 px-4 py-6 sm:px-6 lg:px-8 lg:py-7">
        <div className="max-w-[1500px] space-y-5">
          <header className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
            <div>
              <h1 className="text-xl font-semibold tracking-tight text-gray-900">Entries report</h1>
              <p className="mt-1 max-w-3xl text-sm text-gray-500">
                Patient records checked against what each status requires: personal details, counselling, HIV/HCV,
                surgery team, and documents uploaded in the wrong format.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Button size="icon" aria-label="Refresh" title="Refresh" onClick={() => setApplied({ ...applied })} disabled={loading}>
                <RefreshCw className={`w-4 h-4 ${loading && data ? "animate-spin" : ""}`} aria-hidden />
              </Button>
              <Button variant="primary" icon={Download} loading={exporting} disabled={loading} onClick={exportExcel}>
                Export
              </Button>
            </div>
          </header>

          {/* ── Overview grid ── */}
          <section aria-label="Overview" className="grid grid-cols-1 xl:grid-cols-12 gap-4">
            <div className="xl:col-span-8 bg-white border border-gray-200 rounded-xl p-5">
              <div className="flex items-baseline justify-between gap-3">
                <h2 className="text-sm font-semibold text-gray-900">Data quality</h2>
                <p className="text-xs text-gray-500">
                  {firstLoad ? "Auditing…" : <><span className="font-medium text-gray-900 tabular-nums">{scanned.toLocaleString("en-IN")}</span> patients scanned</>}
                </p>
              </div>
              {/* Composition of the scanned set */}
              <div className="mt-4 flex h-2.5 w-full gap-0.5 overflow-hidden rounded-full bg-gray-100" aria-hidden>
                {!firstLoad && ["high", "medium", "low", "clean"].map((k) =>
                  summary?.[k] ? <div key={k} className={PRIORITY_META[k].bar} style={{ width: `${pct(summary[k])}%` }} /> : null
                )}
              </div>
              <div className="mt-4 grid grid-cols-2 lg:grid-cols-4 gap-px bg-gray-100 rounded-lg overflow-hidden border border-gray-100">
                {["high", "medium", "low", "clean"].map((k) => {
                  const meta = PRIORITY_META[k];
                  const Icon = meta.icon;
                  const active = applied.priority.includes(k);
                  const interactive = k !== "clean";
                  const Tag = interactive ? "button" : "div";
                  return (
                    <Tag
                      key={k}
                      {...(interactive ? { type: "button", onClick: () => setPriorityApplied(k), "aria-pressed": active } : {})}
                      className={`text-left px-4 py-3 transition-colors duration-150 ${active ? "bg-indigo-50" : "bg-white"} ${interactive ? "hover:bg-gray-50 press" : ""}`}
                    >
                      <p className="flex items-center gap-1.5 text-[13px] text-gray-600">
                        <span className={`w-2 h-2 rounded-full ${meta.bar}`} aria-hidden />
                        {meta.label}{k !== "clean" && " priority"}
                        {active && <span className="ml-auto text-[11px] font-medium text-indigo-700">Filtered</span>}
                      </p>
                      {firstLoad ? <Skeleton className="h-6 w-14 mt-1.5" /> : (
                        <p className="mt-1 flex items-baseline gap-2">
                          <span className="text-xl font-semibold tracking-tight tabular-nums text-gray-900">{(summary?.[k] ?? 0).toLocaleString("en-IN")}</span>
                          <span className="text-xs text-gray-500 tabular-nums">{pct(summary?.[k] ?? 0)}%</span>
                        </p>
                      )}
                      <p className="mt-0.5 flex items-center gap-1 text-xs text-gray-500"><Icon className={`w-3 h-3 ${meta.text}`} aria-hidden />{meta.caption}</p>
                    </Tag>
                  );
                })}
              </div>
            </div>

            <div className="xl:col-span-4 bg-white border border-gray-200 rounded-xl p-5">
              <div className="flex items-baseline justify-between gap-3 mb-4">
                <h2 className="text-sm font-semibold text-gray-900">Most common gaps</h2>
                <p className="text-xs text-gray-500">In this selection</p>
              </div>
              {firstLoad ? (
                <div className="space-y-3">{Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-6 w-full" />)}</div>
              ) : topIssues.length === 0 ? (
                <p className="py-8 text-center text-sm text-gray-500">No recurring gaps.</p>
              ) : (
                <ol className="space-y-2.5">
                  {topIssues.slice(0, 5).map((t) => (
                    <li key={`${t.label}-${t.severity}`}>
                      <div className="flex items-baseline justify-between gap-3 text-[13px]">
                        <span className="flex items-center gap-1.5 min-w-0 text-gray-700">
                          <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${PRIORITY_META[t.severity].bar}`} aria-hidden />
                          <span className="truncate">{t.label}</span>
                          <span className="sr-only">({t.severity} priority)</span>
                        </span>
                        <span className="tabular-nums font-medium text-gray-900">{t.count.toLocaleString("en-IN")}</span>
                      </div>
                      <div className="mt-1 h-1 rounded-full bg-gray-100 overflow-hidden" aria-hidden>
                        <div className="h-full rounded-full bg-gray-400" style={{ width: `${(t.count / topMax) * 100}%` }} />
                      </div>
                    </li>
                  ))}
                </ol>
              )}
            </div>
          </section>

          {/* ── List ── */}
          <section className="bg-white border border-gray-200 rounded-xl">
            {/* Toolbar: the frequent filters inline, the rest behind "More filters" */}
            <form
              onSubmit={(e) => { e.preventDefault(); apply(); }}
              className="flex flex-wrap items-end gap-3 px-4 py-3 border-b border-gray-200"
            >
              <label className="block w-full sm:w-64">
                <span className="sr-only">Search patients</span>
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400 pointer-events-none" aria-hidden />
                  <input
                    type="search"
                    value={filters.search}
                    onChange={(e) => setFilters((f) => ({ ...f, search: e.target.value }))}
                    placeholder="Name or phone"
                    className={inputClass(false, "pl-9")}
                  />
                </div>
              </label>
              <div className="w-full sm:w-52">
                <SearchableMultiSelect label="Branch" icon={Building2} value={filters.branches} onChange={(branches) => setFilters((f) => ({ ...f, branches }))} options={opts(booksBranches)} allLabel="All branches" />
              </div>
              <div className="w-full sm:w-60">
                <SearchableMultiSelect label="Status" icon={ClipboardList} value={filters.statuses} onChange={(statuses) => setFilters((f) => ({ ...f, statuses }))} options={opts(ALL_STATUSES)} allLabel="Booking / surgery / closed" />
              </div>
              <Button onClick={() => setShowFilters((s) => !s)} aria-expanded={showFilters} icon={SlidersHorizontal} className={showFilters ? "border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-50" : ""}>
                More filters
              </Button>
              <div className="flex items-center gap-2 ml-auto">
                <Button variant="ghost" onClick={reset}>Reset</Button>
                <Button type="submit" variant="primary" disabled={!dirty}>Apply</Button>
              </div>

              {showFilters && (
                <div className="expand-in basis-full grid gap-3 pt-3 border-t border-gray-100 sm:grid-cols-2 lg:grid-cols-6">
                  <div className="lg:col-span-2">
                    <SearchableMultiSelect label="Issue area" icon={MapPin} value={filters.sections} onChange={(sections) => setFilters((f) => ({ ...f, sections }))} options={opts(ISSUE_SECTIONS)} allLabel="All areas" />
                  </div>
                  <label className="block">
                    <span className="block mb-1.5 text-xs font-medium text-gray-600">Date field</span>
                    <SmartSelect value={filters.dateField} onChange={(e) => setFilters((f) => ({ ...f, dateField: e.target.value }))} className={inputClass(false, "pr-8")}>
                      {DATE_FIELDS.map((d) => <option key={d.value} value={d.value}>{d.label}</option>)}
                    </SmartSelect>
                  </label>
                  <label className="block">
                    <span className="block mb-1.5 text-xs font-medium text-gray-600">From</span>
                    <input type="date" value={filters.dateFrom} max={filters.dateTo || undefined} onChange={(e) => setFilters((f) => ({ ...f, dateFrom: e.target.value }))} className={inputClass(false)} />
                  </label>
                  <label className="block">
                    <span className="block mb-1.5 text-xs font-medium text-gray-600">To</span>
                    <input type="date" value={filters.dateTo} min={filters.dateFrom || undefined} onChange={(e) => setFilters((f) => ({ ...f, dateTo: e.target.value }))} className={inputClass(false)} />
                  </label>
                  <label className="block">
                    <span className="block mb-1.5 text-xs font-medium text-gray-600">Sort</span>
                    <SmartSelect value={filters.sort} onChange={(e) => setFilters((f) => ({ ...f, sort: e.target.value }))} className={inputClass(false, "pr-8")}>
                      {SORTS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
                    </SmartSelect>
                  </label>
                  <fieldset className="lg:col-span-3">
                    <legend className="mb-1.5 text-xs font-medium text-gray-600">Priority</legend>
                    <div className="flex gap-1.5">
                      {["high", "medium", "low"].map((p) => (
                        <button key={p} type="button" aria-pressed={filters.priority.includes(p)} onClick={() => togglePriority(p)}
                          className={`h-8 px-3 rounded-lg border text-[13px] transition-colors duration-150 ${filters.priority.includes(p) ? "border-indigo-200 bg-indigo-50 text-indigo-700 font-medium" : "border-gray-200 bg-white text-gray-600 hover:bg-gray-50"}`}>
                          {PRIORITY_META[p].label}
                        </button>
                      ))}
                    </div>
                  </fieldset>
                  <fieldset className="lg:col-span-3">
                    <legend className="mb-1.5 text-xs font-medium text-gray-600">Issue type</legend>
                    <div className="flex flex-wrap gap-1.5">
                      {Object.entries(TYPE_META).map(([t, m]) => (
                        <button key={t} type="button" aria-pressed={filters.types.includes(t)} onClick={() => toggleType(t)}
                          className={`h-8 px-3 rounded-lg border text-[13px] transition-colors duration-150 ${filters.types.includes(t) ? "border-indigo-200 bg-indigo-50 text-indigo-700 font-medium" : "border-gray-200 bg-white text-gray-600 hover:bg-gray-50"}`}>
                          {m.label}
                        </button>
                      ))}
                    </div>
                  </fieldset>
                </div>
              )}
            </form>

            <div className="flex items-center justify-between px-4 h-11 border-b border-gray-100 text-[13px]">
              <p className="text-gray-600">
                {firstLoad ? "Auditing…" : <><span className="font-medium text-gray-900 tabular-nums">{(data?.total || 0).toLocaleString("en-IN")}</span> patients need attention</>}
              </p>
              {dirty && <p className="text-xs text-amber-700">Filters changed. Apply to update.</p>}
            </div>

            {err ? (
              <ErrorState description={err} onRetry={() => setApplied({ ...applied })} />
            ) : firstLoad ? (
              <div className="divide-y divide-gray-100" aria-busy="true">
                {Array.from({ length: 8 }).map((_, i) => (
                  <div key={i} className="flex items-center gap-6 px-4 h-14"><Skeleton className="h-4 w-40" /><Skeleton className="h-4 w-20" /><Skeleton className="h-4 w-24" /><Skeleton className="h-2 w-36" /><Skeleton className="h-4 w-48 ml-auto" /></div>
                ))}
              </div>
            ) : rows.length === 0 ? (
              <EmptyState icon={CheckCircle2} title="No entry problems found" description="Every patient in this selection has what their status requires." />
            ) : (
              <div className={`${table.wrap} transition-opacity duration-150 ${loading ? "opacity-60" : ""}`} aria-busy={loading || undefined}>
                <table className="w-full text-sm">
                  <thead className="bg-gray-50/80 border-b border-gray-200">
                    <tr>
                      <th className="w-10"><span className="sr-only">Expand</span></th>
                      <th className={table.th}>Patient</th>
                      <th className={table.th}>Branch</th>
                      <th className={table.th}>Status</th>
                      <th className={table.th}>Priority</th>
                      <th className={table.th}>Missing or wrong</th>
                      <th className={table.th}>Dates</th>
                      <th className={table.th}><span className="sr-only">Actions</span></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {rows.map((r) => {
                      const isOpen = !!open[r._id];
                      const alerts = r.issues.filter((i) => i.type !== "missing");
                      const missing = r.issues.filter((i) => i.type === "missing");
                      const shown = [...alerts.slice(0, 2), ...missing.slice(0, alerts.length ? 2 : 4)];
                      return (
                        <Fragment key={r._id}>
                          <tr className="hover:bg-gray-50/70 transition-colors">
                            <td className="pl-3">
                              <button
                                type="button"
                                aria-expanded={isOpen}
                                aria-label={`${isOpen ? "Hide" : "Show"} issues for ${r.name || "patient"}`}
                                onClick={() => setOpen((o) => ({ ...o, [r._id]: !o[r._id] }))}
                                className={buttonClass("ghost", "icon-sm")}
                              >
                                <ChevronRight className={`w-4 h-4 transition-transform duration-200 ${isOpen ? "rotate-90" : ""}`} aria-hidden />
                              </button>
                            </td>
                            <td className="px-4 py-2.5">
                              <p className="font-medium text-gray-900">{r.name || "—"}</p>
                              <p className="text-xs text-gray-500 tabular-nums">{r.phone || "—"}{r.counsellor ? ` · ${r.counsellor}` : ""}</p>
                            </td>
                            <td className={table.td}>{r.branch || "—"}</td>
                            <td className={table.td}>{statusLabel(r.status)}</td>
                            <td className="px-4 py-2.5"><PriorityBar counts={r.counts} priority={r.priority} /></td>
                            <td className="px-4 py-2.5 max-w-sm">
                              <div className="flex flex-wrap gap-1">
                                {shown.map((i, idx) => (
                                  <Badge key={idx} tone={i.type !== "missing" ? "red" : i.severity === "high" ? "red" : i.severity === "medium" ? "amber" : "gray"}>
                                    {i.type !== "missing" && <AlertOctagon className="w-3 h-3" aria-hidden />}
                                    {i.label}
                                  </Badge>
                                ))}
                                {r.issues.length > shown.length && <Badge>+{r.issues.length - shown.length} more</Badge>}
                              </div>
                            </td>
                            <td className="px-4 py-2.5 text-xs text-gray-500 whitespace-nowrap">
                              <p>Visit {fmtDate(r.visitDate)}</p>
                              {r.surgeryDate && <p className="mt-0.5">Surgery {fmtDate(r.surgeryDate)}</p>}
                            </td>
                            <td className="px-4 py-2.5 text-right whitespace-nowrap">
                              <Button size="sm" href={`/admin/patients/edit/${r._id}`} icon={Pencil}>Fix</Button>
                            </td>
                          </tr>
                          {isOpen && (
                            <tr>
                              <td colSpan={8} className="p-0"><IssueDetails row={r} /></td>
                            </tr>
                          )}
                        </Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {!err && data && (data.total || 0) > 0 && (
              <Pagination
                page={page}
                pageSize={applied.limit}
                total={data.total || 0}
                sizes={[25, 50, 100, 200]}
                loading={loading}
                onPage={(p) => { setOpen({}); setPage(p); }}
                onPageSize={(n) => { setFilters((f) => ({ ...f, limit: n })); setApplied((a) => ({ ...a, limit: n })); setPage(1); setOpen({}); }}
              />
            )}
          </section>
        </div>
      </main>
    </div>
  );
}
