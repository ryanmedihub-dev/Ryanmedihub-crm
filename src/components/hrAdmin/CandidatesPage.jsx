"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Plus, Download, Search, Pencil, UserCheck, UserX, FileCheck2, ArrowRight, X } from "lucide-react";
import {
  Page, PageHeader, Panel, Button, Input, Badge, EmptyState, ErrorState, Skeleton, Pagination, table, buttonClass,
} from "@/components/ui";
import SmartSelect from "@/components/ui/SmartSelect";
import { useToast } from "@/components/Toast";
import { useDebounced } from "@/lib/useDebounced";
import { exportWorkbook, fetchAllPages } from "@/lib/exportToExcel";
import CandidateFormModal from "./CandidateFormModal";
import StartOnboardingModal from "./StartOnboardingModal";

const TABS = [
  ["", "All"], ["Applied", "Applied"], ["Interview Scheduled", "Interview scheduled"],
  ["Selected", "Selected"], ["On Hold", "On hold"], ["Rejected", "Rejected"],
];
const STATUS_TONE = { Applied: "gray", "Interview Scheduled": "blue", Selected: "green", Rejected: "red", "On Hold": "amber" };
const RANGES = [["", "Any time"], ["today", "Today"], ["7d", "Last 7 days"], ["30d", "Last 30 days"], ["month", "This month"], ["custom", "Custom"]];
const RATING_KEYS = ["communication", "technicalKnowledge", "personality", "motivation", "stability"];
const EMPTY_FILTERS = { search: "", position: "", source: "", range: "", from: "", to: "", onboarding: "" };
const sel = "h-9 pl-3 pr-8 text-sm text-gray-700 bg-white border border-gray-200 rounded-lg shadow-xs hover:border-gray-300";

// YYYY-MM-DD in IST.
const istDay = (d = new Date()) => d.toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
function rangeDates(range) {
  const today = istDay();
  const back = (n) => istDay(new Date(Date.now() - n * 86_400_000));
  if (range === "today") return { from: today, to: today };
  if (range === "7d") return { from: back(6), to: today };
  if (range === "30d") return { from: back(29), to: today };
  if (range === "month") return { from: today.slice(0, 8) + "01", to: today };
  return null;
}

export const avgScore = (c) => {
  const vals = RATING_KEYS.map((k) => Number(c[k])).filter((v) => v > 0);
  return vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
};
const fmtDate = (d) => (d ? new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" }) : "—");
const sourceLabel = (s) => (s === "qr" ? "Visited (QR)" : s === "direct" ? "Applied online" : s || "—");

function OnboardingBadge({ c }) {
  const o = c.onboarding;
  if (!o) return c.status === "Selected" ? <Badge tone="gray">Not started</Badge> : <span className="text-gray-400">—</span>;
  if (o.status === "DOCS_PENDING") return <Badge tone="amber">Docs pending {o.progress.done}/{o.progress.required}</Badge>;
  if (o.status === "DOCS_SUBMITTED") return <Badge tone="blue">Docs submitted</Badge>;
  if (o.status === "EMPLOYEE_CREATED") return <Badge tone="indigo">Employee created</Badge>;
  if (o.status === "OFFER_ISSUED") return <Badge tone="green">Offer issued</Badge>;
  return <Badge tone="gray">{o.status}</Badge>;
}

export default function CandidatesPage({ selectedOnly = false }) {
  const toast = useToast();
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [status, setStatus] = useState(selectedOnly ? "Selected" : "");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState(null); // candidate | "new" | null
  const [onboardFor, setOnboardFor] = useState(null);
  const [rowBusy, setRowBusy] = useState(null);
  const [exporting, setExporting] = useState(false);
  const reqId = useRef(0);
  const search = useDebounced(filters.search, 300);

  const params = useCallback((extra = {}) => {
    const p = new URLSearchParams();
    const dates = filters.range === "custom" ? { from: filters.from, to: filters.to } : rangeDates(filters.range) || {};
    const all = { status, search: search.trim(), position: filters.position, source: filters.source, onboarding: filters.onboarding, ...dates, ...extra };
    for (const [k, v] of Object.entries(all)) if (v) p.set(k, v);
    return p;
  }, [filters, status, search]);

  const load = useCallback(async () => {
    const id = ++reqId.current;
    setLoading(true);
    setError("");
    try {
      const res = await fetch(`/api/hr-admin/candidates?${params({ page, pageSize })}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.message || json.error || "Couldn't load candidates");
      if (id === reqId.current) setData(json);
    } catch (err) {
      if (id === reqId.current) setError(err.message);
    } finally {
      if (id === reqId.current) setLoading(false);
    }
  }, [params, page, pageSize]);

  useEffect(() => { load(); }, [load]);

  const setFilter = (k) => (e) => { setFilters((f) => ({ ...f, [k]: e.target.value })); setPage(1); };
  const hasFilters = Object.entries(filters).some(([, v]) => v);

  async function setCandidateStatus(c, next) {
    setRowBusy(c._id);
    try {
      const res = await fetch(`/api/hr-admin/candidates/${c._id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: next }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.message || "Couldn't update the status");
      toast.success(`${c.name} marked ${next.toLowerCase()}`);
      if (next === "Selected" && !c.onboarding) setOnboardFor({ ...c, ...json.candidate });
      load();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setRowBusy(null);
    }
  }

  function onSaved(candidate, prevStatus) {
    setEditing(null);
    if (candidate.status === "Selected" && prevStatus !== "Selected") {
      const row = data?.rows.find((r) => r._id === candidate._id);
      if (!row?.onboarding) setOnboardFor(candidate);
    }
    load();
  }

  async function exportExcel() {
    setExporting(true);
    try {
      const { rows, truncated } = await fetchAllPages(
        (p, limit) => `/api/hr-admin/candidates?${params({ page: p, pageSize: limit })}`, "rows", { limit: 100 },
      );
      await exportWorkbook({
        filename: `Candidates_${istDay()}.xlsx`,
        books: false,
        sheets: [{
          name: "Candidates",
          rows: rows.map((c) => ({
            Name: c.name, Phone: c.phone || "", Email: c.email || "", Position: c.position, Source: sourceLabel(c.source),
            Experience: c.experienceType || "", "Expected salary": c.expectedSalary || "", "Final salary": c.finalSalary || "",
            "Interview date": c.interviewDate ? new Date(c.interviewDate) : "", Score: avgScore(c)?.toFixed(1) || "",
            Status: c.status, Onboarding: c.onboarding?.status || "", "Assigned HR": c.assignedHr?.name || "",
            "Created": new Date(c.createdAt),
          })),
        }],
      });
      if (truncated) toast.warning("The export was cut off at 5,000 rows. Narrow the filters to get the rest.");
    } catch {
      toast.error("Couldn't export candidates");
    } finally {
      setExporting(false);
    }
  }

  const counts = data?.counts || {};
  const rows = data?.rows || [];

  return (
    <Page>
      <PageHeader
        title={selectedOnly ? "Selected candidates" : "Candidates"}
        description={selectedOnly ? "Candidates marked selected. Start onboarding to collect their documents." : "Everyone who has applied or been interviewed."}
        actions={
          <>
            <Button icon={Download} loading={exporting} onClick={exportExcel} disabled={!data?.total}>Export</Button>
            <Button variant="primary" icon={Plus} onClick={() => setEditing("new")}>Add candidate</Button>
          </>
        }
      />

      {!selectedOnly && (
        <div role="tablist" aria-label="Status" className="inline-flex flex-wrap gap-1 p-1 mb-4 bg-gray-100 rounded-lg">
          {TABS.map(([value, label]) => {
            const n = value ? counts[value] : counts.all;
            const active = status === value;
            return (
              <button
                key={label}
                role="tab"
                aria-selected={active}
                onClick={() => { setStatus(value); setPage(1); }}
                className={`h-8 px-3 rounded-md text-[13px] font-medium transition-colors ${active ? "bg-white text-gray-900 shadow-xs" : "text-gray-600 hover:text-gray-900"}`}
              >
                {label}
                {n !== undefined && <span className="ml-1.5 tabular-nums text-gray-500">{n.toLocaleString("en-IN")}</span>}
              </button>
            );
          })}
        </div>
      )}

      <Panel flush>
        <div className="flex flex-wrap items-center gap-2 px-4 py-3 border-b border-gray-100">
          <div className="relative w-full sm:w-64">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" aria-hidden />
            <Input aria-label="Search candidates" placeholder="Name, phone or email" value={filters.search} onChange={setFilter("search")} className="pl-9" />
          </div>
          <SmartSelect aria-label="Position" value={filters.position} onChange={setFilter("position")} className={sel}>
            <option value="">All positions</option>
            {(data?.positions || []).map((p) => <option key={p} value={p}>{p}</option>)}
          </SmartSelect>
          <SmartSelect aria-label="Source" value={filters.source} onChange={setFilter("source")} className={sel}>
            <option value="">All sources</option>
            {(data?.sources || []).map((s) => <option key={s} value={s}>{sourceLabel(s)}</option>)}
          </SmartSelect>
          <SmartSelect aria-label="Date" value={filters.range} onChange={setFilter("range")} className={sel}>
            {RANGES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </SmartSelect>
          {filters.range === "custom" && (
            <>
              <Input type="date" aria-label="From" value={filters.from} onChange={setFilter("from")} className="w-40" />
              <Input type="date" aria-label="To" value={filters.to} onChange={setFilter("to")} className="w-40" />
            </>
          )}
          <SmartSelect aria-label="Onboarding" value={filters.onboarding} onChange={setFilter("onboarding")} className={sel}>
            <option value="">Onboarding: any</option>
            <option value="none">Not started</option>
            <option value="active">In progress</option>
          </SmartSelect>
          {hasFilters && (
            <Button variant="ghost" size="sm" icon={X} onClick={() => { setFilters(EMPTY_FILTERS); setPage(1); }}>Clear</Button>
          )}
        </div>

        {error ? (
          <ErrorState description={error} onRetry={load} />
        ) : !loading && rows.length === 0 ? (
          <EmptyState
            title={hasFilters || status ? "No candidates match" : "No candidates yet"}
            description={hasFilters ? "Try clearing a filter." : "Add a walk-in candidate, or they appear here once they apply."}
          />
        ) : (
          <div className={`${table.wrap} max-h-[calc(100dvh-20rem)]`}>
            <table className={table.table}>
              <thead className={table.thead}>
                <tr>
                  <th className={table.th}>Candidate</th>
                  <th className={table.th}>Position</th>
                  <th className={table.th}>Source</th>
                  <th className={table.th}>Interview</th>
                  <th className={table.thNum}>Score</th>
                  <th className={table.th}>Status</th>
                  <th className={table.th}>Onboarding</th>
                  <th className={table.th}><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody className={table.tbody}>
                {loading && !data
                  ? Array.from({ length: 8 }, (_, i) => (
                      <tr key={i}>{Array.from({ length: 8 }, (_, j) => <td key={j} className={table.td}><Skeleton className="h-4 w-full max-w-32" /></td>)}</tr>
                    ))
                  : rows.map((c) => {
                      const score = avgScore(c);
                      const busy = rowBusy === c._id;
                      return (
                        <tr key={c._id} className={`${table.tr} ${loading ? "opacity-60" : ""}`}>
                          <td className={table.td}>
                            <button type="button" onClick={() => setEditing(c)} className="text-left font-medium text-gray-900 hover:text-indigo-700">{c.name}</button>
                            <div className="text-xs text-gray-500 tabular-nums">{c.phone || c.email || "—"}</div>
                          </td>
                          <td className={table.td}>{c.position}</td>
                          <td className={table.td}>{sourceLabel(c.source)}</td>
                          <td className={table.td}>{fmtDate(c.interviewDate)}</td>
                          <td className={table.tdNum}>{score ? <>{score.toFixed(1)}<span className="text-gray-400">/10</span></> : <span className="text-gray-400">—</span>}</td>
                          <td className={table.td}><Badge tone={STATUS_TONE[c.status]}>{c.status}</Badge></td>
                          <td className={table.td}><OnboardingBadge c={c} /></td>
                          <td className={`${table.td} text-right`}>
                            <div className="inline-flex items-center gap-1">
                              {c.onboarding ? (
                                <Link href={`/hr-admin/onboarding/${c.onboarding._id}`} className={buttonClass("secondary", "sm")}>
                                  Open onboarding <ArrowRight className="w-3.5 h-3.5" aria-hidden />
                                </Link>
                              ) : c.status === "Selected" ? (
                                <Button size="sm" variant="primary" icon={FileCheck2} onClick={() => setOnboardFor(c)}>Start onboarding</Button>
                              ) : (
                                <Button size="sm" icon={UserCheck} loading={busy} onClick={() => setCandidateStatus(c, "Selected")}>Select</Button>
                              )}
                              {c.status !== "Rejected" && !c.onboarding && (
                                <Button size="icon-sm" variant="ghost" aria-label={`Reject ${c.name}`} title="Reject" disabled={busy} onClick={() => setCandidateStatus(c, "Rejected")}>
                                  <UserX className="w-4 h-4" aria-hidden />
                                </Button>
                              )}
                              <Button size="icon-sm" variant="ghost" aria-label={`View or edit ${c.name}`} title="View / edit" onClick={() => setEditing(c)}>
                                <Pencil className="w-4 h-4" aria-hidden />
                              </Button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
              </tbody>
            </table>
          </div>
        )}

        {!error && (
          <Pagination
            page={page}
            pageSize={pageSize}
            total={data?.total || 0}
            loading={loading}
            onPage={setPage}
            onPageSize={(n) => { setPageSize(n); setPage(1); }}
          />
        )}
      </Panel>

      {editing && (
        <CandidateFormModal candidate={editing === "new" ? null : editing} onClose={() => setEditing(null)} onSaved={onSaved} />
      )}
      {onboardFor && (
        <StartOnboardingModal candidate={onboardFor} onClose={() => { setOnboardFor(null); load(); }} />
      )}
    </Page>
  );
}
