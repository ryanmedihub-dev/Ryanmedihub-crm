"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import SuperAdminSidebar from "@/components/Sidebars/SuperAdminSidebar";
import { Eye, RefreshCw, Search, Star } from "lucide-react";
import { Badge, Button, EmptyState, ErrorState, Modal, Pagination, Skeleton, inputClass, table } from "@/components/ui";
import { useDebounced } from "@/lib/useDebounced";
import SmartSelect from "@/components/ui/SmartSelect";

const DATE_RANGES = ["Today", "Yesterday", "Last 7 Days", "Last 30 Days", "All Time", "Custom"];

const HR_STATUSES = [
  { value: "",                     label: "All Statuses" },
  { value: "Applied",              label: "Applied" },
  { value: "Interview Scheduled",  label: "Interview Scheduled" },
  { value: "Selected",             label: "Selected" },
  { value: "Rejected",             label: "Rejected" },
  { value: "On Hold",              label: "On Hold" },
];

const fmt    = (n) => new Intl.NumberFormat("en-IN").format(n || 0);
const fmtPay = (n) => n ? `₹${new Intl.NumberFormat("en-IN").format(n)}` : "—";

function buildDateRange(range, custom) {
  if (range === "All Time") return { from: null, to: null };
  const now = new Date();
  let from = new Date(), to = new Date();
  to.setHours(23, 59, 59, 999);
  if (range === "Today") {
    from.setHours(0, 0, 0, 0);
  } else if (range === "Yesterday") {
    from.setDate(from.getDate() - 1); from.setHours(0, 0, 0, 0);
    to = new Date(from); to.setHours(23, 59, 59, 999);
  } else if (range === "Last 7 Days") {
    from.setDate(from.getDate() - 6); from.setHours(0, 0, 0, 0);
  } else if (range === "Last 30 Days") {
    from.setDate(from.getDate() - 29); from.setHours(0, 0, 0, 0);
  } else if (range === "Custom" && custom.from) {
    from = new Date(custom.from); from.setHours(0, 0, 0, 0);
    to   = custom.to ? new Date(custom.to) : new Date(custom.from);
    to.setHours(23, 59, 59, 999);
  }
  return { from: from.toISOString(), to: to.toISOString() };
}

const STATUS_TONE = { Applied: "indigo", "Interview Scheduled": "amber", Selected: "green", Rejected: "red", "On Hold": "gray" };
const fmtDay = (d) => (d ? new Date(d).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric", timeZone: "Asia/Kolkata" }) : "—");
const sourceLabel = (s) => (s === "qr" ? "Visited (QR)" : s === "direct" ? "Applied online" : s || "—");

function Detail({ label, children, wide }) {
  return (
    <div className={wide ? "col-span-2" : ""}>
      <dt className="text-xs text-gray-500">{label}</dt>
      <dd className="mt-0.5 text-sm text-gray-900 break-words">{children || "—"}</dd>
    </div>
  );
}

function CandidateModal({ candidate, onClose }) {
  const scoreFields = [
    ["communication", "Communication"],
    ["technicalKnowledge", "Technical knowledge"],
    ["personality", "Personality"],
    ["motivation", "Motivation"],
    ["stability", "Stability"],
  ].filter(([k]) => candidate[k] != null);
  const avg = scoreFields.length ? (scoreFields.reduce((s, [k]) => s + candidate[k], 0) / scoreFields.length).toFixed(1) : null;

  return (
    <Modal
      size="lg"
      onClose={onClose}
      title={candidate.name}
      description={[candidate.position, sourceLabel(candidate.source)].filter(Boolean).join(" · ")}
      footer={<Button onClick={onClose}>Close</Button>}
    >
      <div className="space-y-6">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={STATUS_TONE[candidate.status] || "gray"}>{candidate.status}</Badge>
          {avg && <Badge tone="amber"><Star className="w-3 h-3 fill-current" aria-hidden />{avg}/10 average</Badge>}
        </div>

        <section aria-label="Contact">
          <h3 className="text-[13px] font-semibold text-gray-900 mb-3">Contact</h3>
          <dl className="grid grid-cols-2 gap-x-6 gap-y-3">
            <Detail label="Phone">{candidate.phone}</Detail>
            <Detail label="Email">{candidate.email}</Detail>
            {candidate.address && <Detail label="Address" wide>{candidate.address}</Detail>}
          </dl>
        </section>

        <section aria-label="Experience and salary" className="pt-5 border-t border-gray-100">
          <h3 className="text-[13px] font-semibold text-gray-900 mb-3">Experience and salary</h3>
          <dl className="grid grid-cols-2 sm:grid-cols-3 gap-x-6 gap-y-3">
            <Detail label="Experience">{candidate.experienceType}</Detail>
            <Detail label="Years">{candidate.yearsOfExperience ? `${candidate.yearsOfExperience} yrs` : null}</Detail>
            <Detail label="Previous company">{[candidate.previousCompany, candidate.previousPosition].filter(Boolean).join(" · ")}</Detail>
            <Detail label="Previous salary">{fmtPay(candidate.previousSalary)}</Detail>
            <Detail label="Expected">{fmtPay(candidate.expectedSalary)}</Detail>
            <Detail label="Final salary"><span className={candidate.finalSalary ? "font-medium text-emerald-700" : ""}>{fmtPay(candidate.finalSalary)}</span></Detail>
          </dl>
        </section>

        {scoreFields.length > 0 && (
          <section aria-label="Evaluation" className="pt-5 border-t border-gray-100">
            <h3 className="text-[13px] font-semibold text-gray-900 mb-3">Evaluation</h3>
            <ul className="space-y-2.5">
              {scoreFields.map(([k, label]) => (
                <li key={k} className="grid grid-cols-[9rem_minmax(0,1fr)_3rem] items-center gap-3 text-[13px]">
                  <span className="text-gray-600">{label}</span>
                  <span className="h-1.5 rounded-full bg-gray-100 overflow-hidden" aria-hidden>
                    <span className="block h-full rounded-full bg-indigo-500" style={{ width: `${candidate[k] * 10}%` }} />
                  </span>
                  <span className="text-right tabular-nums font-medium text-gray-900">{candidate[k]}/10</span>
                </li>
              ))}
            </ul>
          </section>
        )}

        {(candidate.hrComments || candidate.finalRemarks || candidate.reasonForLeaving) && (
          <section aria-label="Notes" className="pt-5 border-t border-gray-100">
            <h3 className="text-[13px] font-semibold text-gray-900 mb-3">Notes</h3>
            <dl className="space-y-3">
              {candidate.hrComments && <Detail label="HR comments">{candidate.hrComments}</Detail>}
              {candidate.finalRemarks && <Detail label="Final remarks">{candidate.finalRemarks}</Detail>}
              {candidate.reasonForLeaving && <Detail label="Reason for leaving">{candidate.reasonForLeaving}</Detail>}
            </dl>
          </section>
        )}

        <dl className="grid grid-cols-2 sm:grid-cols-3 gap-x-6 gap-y-3 pt-5 border-t border-gray-100">
          <Detail label="Applied on">{fmtDay(candidate.createdAt)}</Detail>
          <Detail label="Interview date">{candidate.interviewDate ? fmtDay(candidate.interviewDate) : null}</Detail>
          <Detail label="Assigned HR">{candidate.assignedHr?.name}</Detail>
        </dl>
      </div>
    </Modal>
  );
}

export default function InterviewsPage() {
  const [activeTab, setActiveTab] = useState("all");
  const [candidates, setCandidates] = useState([]);
  const [stats, setStats] = useState({});
  const [pagination, setPagination] = useState({ total: 0, page: 1, limit: 25, pages: 1 });
  const [loading, setLoading] = useState(true);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebounced(search.trim(), 350);
  const [status, setStatus] = useState("");
  const [dateRange, setDateRange] = useState("Last 30 Days");
  const [custom, setCustom] = useState({ from: "", to: "" });
  const [limit, setLimit] = useState(25);
  const [selected, setSelected] = useState(null);
  const reqId = useRef(0);

  const sourceParam = activeTab === "visited" ? "qr" : activeTab === "applied" ? "direct" : "";

  const fetchCandidates = useCallback(async (page = 1) => {
    if (dateRange === "Custom" && !custom.from) return;
    const id = ++reqId.current;
    setLoading(true);
    setError("");
    try {
      const { from, to } = buildDateRange(dateRange, custom);
      const params = new URLSearchParams({ page, limit });
      if (sourceParam) params.append("source", sourceParam);
      if (status) params.append("status", status);
      if (from) params.append("from", from);
      if (to) params.append("to", to);
      if (debouncedSearch) params.append("search", debouncedSearch);
      const res = await fetch(`/api/super-admin/interviews?${params}`);
      const json = await res.json();
      if (id !== reqId.current) return;
      if (!res.ok || !json.success) throw new Error(json.message || json.error || "Couldn't load candidates");
      setCandidates(json.candidates);
      setStats(json.stats || {});
      setPagination(json.pagination);
    } catch (err) {
      if (id === reqId.current) setError(err.message);
    } finally {
      if (id === reqId.current) { setLoading(false); setLoaded(true); }
    }
  }, [sourceParam, status, dateRange, custom, debouncedSearch, limit]);

  useEffect(() => { fetchCandidates(1); }, [fetchCandidates]);

  const total = stats.total || 0;
  const kpis = [
    { label: "Candidates", value: fmt(total), sub: dateRange },
    { label: "Visited (QR)", value: fmt(stats.visitedCount), sub: total ? `${Math.round(((stats.visitedCount || 0) / total) * 100)}% of candidates` : "—", tab: "visited" },
    { label: "Applied online", value: fmt(stats.appliedCount), sub: total ? `${Math.round(((stats.appliedCount || 0) / total) * 100)}% of candidates` : "—", tab: "applied" },
    { label: "Selected", value: fmt(stats.selected), sub: `${stats.selectionRate || 0}% selection rate` },
    { label: "Scheduled", value: fmt(stats.scheduled), sub: "Interviews upcoming" },
    { label: "Rejected", value: fmt(stats.rejected), sub: "Not hired" },
  ];

  return (
    <div className="flex min-h-screen">
      <SuperAdminSidebar />

      <main className="flex-1 min-w-0 px-4 py-6 sm:px-6 lg:px-8 lg:py-7">
        <div className="max-w-[1500px] space-y-5">
          <header className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
            <div>
              <h1 className="text-xl font-semibold tracking-tight text-gray-900">Interview candidates</h1>
              <p className="mt-1 text-sm text-gray-500">People who applied online or walked in after scanning the QR code.</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <SmartSelect aria-label="Date range" value={dateRange} onChange={(e) => setDateRange(e.target.value)} className={inputClass(false, "w-auto pr-8")}>
                {DATE_RANGES.map((r) => <option key={r}>{r}</option>)}
              </SmartSelect>
              {dateRange === "Custom" && (
                <>
                  <input type="date" aria-label="From" value={custom.from} onChange={(e) => setCustom((p) => ({ ...p, from: e.target.value }))} className={inputClass(false, "w-auto")} />
                  <input type="date" aria-label="To" value={custom.to} min={custom.from} onChange={(e) => setCustom((p) => ({ ...p, to: e.target.value }))} className={inputClass(false, "w-auto")} />
                </>
              )}
              <SmartSelect aria-label="Status" value={status} onChange={(e) => setStatus(e.target.value)} className={inputClass(false, "w-auto pr-8")}>
                {HR_STATUSES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
              </SmartSelect>
              <Button size="icon" aria-label="Refresh" title="Refresh" onClick={() => fetchCandidates(pagination.page)} disabled={loading}>
                <RefreshCw className={`w-4 h-4 ${loading && loaded ? "animate-spin" : ""}`} aria-hidden />
              </Button>
            </div>
          </header>

          {/* One hairline strip; the two source cells also filter the list */}
          <section aria-label="Summary" className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-px bg-gray-200 border border-gray-200 rounded-xl overflow-hidden">
            {kpis.map((k) => {
              const active = k.tab && activeTab === k.tab;
              const Tag = k.tab ? "button" : "div";
              return (
                <Tag
                  key={k.label}
                  {...(k.tab ? { type: "button", "aria-pressed": active, onClick: () => setActiveTab(active ? "all" : k.tab) } : {})}
                  className={`text-left px-4 py-3.5 min-w-0 transition-colors duration-150 ${active ? "bg-indigo-50" : "bg-white"} ${k.tab ? "press hover:bg-gray-50" : ""}`}
                >
                  <p className={`text-[13px] truncate ${active ? "text-indigo-700 font-medium" : "text-gray-500"}`}>{k.label}</p>
                  {!loaded ? <Skeleton className="h-7 w-16 mt-1.5" /> : <p className="mt-1 text-2xl font-semibold tracking-tight tabular-nums text-gray-900">{k.value}</p>}
                  <p className="mt-0.5 text-xs text-gray-500 truncate">{k.sub}</p>
                </Tag>
              );
            })}
          </section>

          <section className="bg-white border border-gray-200 rounded-xl">
            <div className="flex flex-wrap items-center justify-between gap-3 px-4 border-b border-gray-200">
              <div role="tablist" aria-label="Source" className="flex gap-1 -mb-px">
                {[["all", "All candidates"], ["visited", "Visited (QR)"], ["applied", "Applied online"]].map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    role="tab"
                    aria-selected={activeTab === id}
                    onClick={() => setActiveTab(id)}
                    className={`h-11 px-3 border-b-2 text-sm whitespace-nowrap transition-colors duration-150 ${activeTab === id ? "border-indigo-600 text-gray-900 font-medium" : "border-transparent text-gray-500 hover:text-gray-900 hover:border-gray-300"}`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <div className="relative w-full sm:w-72 py-2">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400 pointer-events-none" aria-hidden />
                <input type="search" aria-label="Search candidates" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Name, phone or position" className={inputClass(false, "pl-9")} />
              </div>
            </div>

            {error ? (
              <ErrorState description={error} onRetry={() => fetchCandidates(pagination.page)} />
            ) : !loaded ? (
              <div className="divide-y divide-gray-100" aria-busy="true">
                {Array.from({ length: 8 }).map((_, i) => (
                  <div key={i} className="flex items-center gap-6 px-4 h-14"><Skeleton className="h-4 w-44" /><Skeleton className="h-4 w-24" /><Skeleton className="h-5 w-20" /><Skeleton className="h-4 w-20 ml-auto" /></div>
                ))}
              </div>
            ) : candidates.length === 0 ? (
              <EmptyState
                title="No candidates match"
                description="Change the date range, status or source to see more."
                action={(status || search || activeTab !== "all") ? <Button size="sm" onClick={() => { setStatus(""); setSearch(""); setActiveTab("all"); }}>Clear filters</Button> : null}
              />
            ) : (
              <div className={`${table.wrap} transition-opacity duration-150 ${loading ? "opacity-60" : ""}`} aria-busy={loading || undefined}>
                <table className="w-full text-left">
                  <thead className="bg-gray-50/80 border-b border-gray-200">
                    <tr>
                      <th className={table.th}>Candidate</th>
                      <th className={table.th}>Position</th>
                      <th className={table.th}>Status</th>
                      <th className={table.th}>Source</th>
                      <th className={table.th}>Experience</th>
                      <th className={table.thNum}>Expected</th>
                      <th className={table.thNum}>Final salary</th>
                      <th className={table.th}>Applied</th>
                      <th className={table.th}><span className="sr-only">Actions</span></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {candidates.map((c) => (
                      <tr key={c._id} className="hover:bg-gray-50/70 transition-colors">
                        <td className="px-4 py-2.5">
                          <button type="button" onClick={() => setSelected(c)} className="text-left">
                            <span className="block font-medium text-gray-900 hover:text-indigo-700">{c.name}</span>
                            <span className="block text-xs text-gray-500 truncate max-w-60">{c.email || c.phone}</span>
                          </button>
                        </td>
                        <td className={table.td}>{c.position || "—"}</td>
                        <td className={table.td}><Badge tone={STATUS_TONE[c.status] || "gray"}>{c.status}</Badge></td>
                        <td className={`${table.td} text-gray-600`}>{sourceLabel(c.source)}</td>
                        <td className={`${table.td} text-gray-600`}>{c.experienceType || "—"}{c.yearsOfExperience ? ` · ${c.yearsOfExperience}y` : ""}</td>
                        <td className={table.tdNum}>{fmtPay(c.expectedSalary)}</td>
                        <td className={table.tdNum}>{c.finalSalary ? <span className="text-emerald-700 font-medium">{fmtPay(c.finalSalary)}</span> : <span className="text-gray-400">—</span>}</td>
                        <td className={`${table.td} text-gray-500`}>{new Date(c.createdAt).toLocaleDateString("en-IN", { day: "2-digit", month: "short", timeZone: "Asia/Kolkata" })}</td>
                        <td className="px-4 py-2 text-right">
                          <Button size="sm" variant="ghost" icon={Eye} onClick={() => setSelected(c)} aria-label={`View ${c.name}`}>View</Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {!error && loaded && pagination.total > 0 && (
              <Pagination
                page={pagination.page}
                pageSize={limit}
                total={pagination.total}
                loading={loading}
                onPage={(p) => fetchCandidates(p)}
                onPageSize={setLimit}
              />
            )}
          </section>
        </div>
      </main>

      {selected && <CandidateModal candidate={selected} onClose={() => setSelected(null)} />}
    </div>
  );
}
