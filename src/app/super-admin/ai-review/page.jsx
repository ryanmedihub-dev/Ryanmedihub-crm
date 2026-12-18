"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, ImageIcon, ListChecks, Loader2, RefreshCw, Sparkles, Star, ThumbsUp, XCircle } from "lucide-react";
import SuperAdminSidebar from "@/components/Sidebars/SuperAdminSidebar";
import { useToast } from "@/components/Toast";
import { Badge, Button, EmptyState, ErrorState, Modal, Pagination, Skeleton, table } from "@/components/ui";

const RATING = {
  5: { label: "Excellent", tone: "green", card: "bg-emerald-50 border-emerald-200 text-emerald-800" },
  4: { label: "Good", tone: "green", card: "bg-emerald-50 border-emerald-200 text-emerald-800" },
  3: { label: "Average", tone: "amber", card: "bg-amber-50 border-amber-200 text-amber-900" },
  2: { label: "Poor", tone: "red", card: "bg-rose-50 border-rose-200 text-rose-800" },
  1: { label: "Very poor", tone: "red", card: "bg-rose-50 border-rose-200 text-rose-800" },
};
const SEVERITY = {
  major: { label: "Serious", tone: "red", dot: "bg-rose-500", order: 0 },
  moderate: { label: "Needs attention", tone: "amber", dot: "bg-amber-500", order: 1 },
  minor: { label: "Small", tone: "gray", dot: "bg-gray-400", order: 2 },
};
const CONFIDENCE = {
  high: "The AI is confident: the photos were clear.",
  medium: "The AI is fairly sure: some views were missing or unclear.",
  low: "The AI is not very sure: too few or unclear photos.",
};
const FILTERS = [
  { value: "", label: "All" },
  { value: "waiting", label: "Not started" },
  { value: "5", label: "5★ Excellent" },
  { value: "4", label: "4★ Good" },
  { value: "3", label: "3★ Average" },
  { value: "2", label: "2★ Poor" },
  { value: "1", label: "1★ Very poor" },
  { value: "processing", label: "In progress" },
  { value: "failed", label: "Failed" },
];

const fmtDate = (d) => (d ? new Date(d).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric", timeZone: "Asia/Kolkata" }) : "—");
const photosOf = (p) => (p?.documents?.images || []).filter((u) => !/\.pdf(\?|$)/i.test(u));
const doctorsOf = (p) => (p?.surgery?.doctor || []).map((d) => d?.name).filter(Boolean).join(", ");
const sortedIssues = (r) => [...(r.issues || [])].sort((a, b) => (SEVERITY[a.severity]?.order ?? 3) - (SEVERITY[b.severity]?.order ?? 3));

function Stars({ value, size = "w-4 h-4" }) {
  return (
    <span className="inline-flex items-center gap-0.5" aria-label={`${value || 0} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <Star key={i} aria-hidden className={`${size} ${i <= (value || 0) ? "fill-amber-400 text-amber-400" : "fill-gray-100 text-gray-300"}`} />
      ))}
    </span>
  );
}

function RatingCell({ r }) {
  if (r.status === "processing") return <Badge tone="blue"><Loader2 className="w-3 h-3 animate-spin" aria-hidden /> Reviewing…</Badge>;
  if (r.status === "waiting") return <Badge>Not started</Badge>;
  if (r.status === "failed") return <Badge tone="red">Failed</Badge>;
  const meta = RATING[r.rating];
  return (
    <div className="flex items-center gap-2">
      <Stars value={r.rating} />
      {meta && <Badge tone={meta.tone}>{meta.label}</Badge>}
    </div>
  );
}

function Section({ icon: Icon, title, tone, children }) {
  return (
    <section>
      <h3 className={`flex items-center gap-2 text-sm font-semibold mb-2.5 ${tone}`}>
        <Icon className="w-4 h-4" aria-hidden /> {title}
      </h3>
      {children}
    </section>
  );
}

function ReportModal({ r, onClose, onRerun, busy }) {
  const p = r.patient || {};
  const meta = RATING[r.rating];
  const photos = photosOf(p);
  const doctors = doctorsOf(p);
  const done = r.status === "done";

  return (
    <Modal
      size="lg"
      title={p.personal?.name || "Patient"}
      description={[p.personal?.branch, `Surgery ${fmtDate(p.surgery?.surgeryDate)}`].filter(Boolean).join(" · ")}
      onClose={onClose}
      footer={
        <>
          <span className="mr-auto text-xs text-gray-500">AI opinion from photos. A doctor should confirm.</span>
          <Button size="sm" icon={RefreshCw} loading={busy} disabled={r.status === "processing"} onClick={() => onRerun(p._id)}>{r.status === "waiting" ? "Start review" : "Review again"}</Button>
          <Button size="sm" variant="primary" onClick={onClose}>Close</Button>
        </>
      }
    >
      <div className="space-y-6">
        {r.status === "waiting" && (
          <p className="rounded-lg border border-gray-200 bg-gray-50 p-4 text-sm text-gray-700">This case has not been reviewed yet. Click “Start review” below to begin.</p>
        )}
        {r.status === "processing" && (
          <div className="flex items-center gap-3 rounded-lg border border-blue-200 bg-blue-50 p-4 text-sm text-blue-800">
            <Loader2 className="w-5 h-5 animate-spin shrink-0" aria-hidden />
            The AI is looking at the photos. This takes a few minutes; the page updates by itself.
          </div>
        )}
        {r.status === "failed" && (
          <div className="flex items-start gap-3 rounded-lg border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
            <XCircle className="w-5 h-5 shrink-0" aria-hidden />
            <div><p className="font-medium">The review could not be done.</p><p className="mt-0.5">{r.error}</p></div>
          </div>
        )}

        {done && r.error && (
          <div className="flex items-start gap-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
            <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden />
            <p>The last “Review again” did not work, so this is the earlier report. Reason: {r.error}</p>
          </div>
        )}

        {done && (
          <div className={`rounded-xl border p-4 sm:p-5 ${meta?.card || "bg-gray-50 border-gray-200"}`}>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <span className="text-3xl font-semibold tabular-nums">{r.rating}<span className="text-base font-normal opacity-70">/5</span></span>
              <Stars value={r.rating} size="w-6 h-6" />
              <span className="text-lg font-semibold">{meta?.label}</span>
            </div>
            <p className="mt-2 text-[15px] font-medium">{r.verdict}</p>
          </div>
        )}

        <dl className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm">
          {[
            ["Technique", p.surgery?.technique || "—"],
            ["Grafts", p.surgery?.graftsImplanted ? p.surgery.graftsImplanted.toLocaleString("en-IN") : "—"],
            ["Doctor", doctors || "—"],
            ["Photos checked", r.imagesReviewed ?? "—"],
          ].map(([k, v]) => (
            <div key={k} className="rounded-lg bg-gray-50 px-3 py-2">
              <dt className="text-xs text-gray-500">{k}</dt>
              <dd className="mt-0.5 font-medium text-gray-900 truncate">{v}</dd>
            </div>
          ))}
        </dl>

        {done && r.summary && (
          <Section icon={Sparkles} title="In short" tone="text-gray-900">
            <p className="text-sm leading-relaxed text-gray-700">{r.summary}</p>
            {r.confidence && <p className="mt-2 text-xs text-gray-500">{CONFIDENCE[r.confidence]}</p>}
          </Section>
        )}

        {done && r.issues?.length > 0 && (
          <Section icon={AlertTriangle} title={`What went wrong (${r.issues.length})`} tone="text-rose-700">
            <ul className="space-y-2">
              {sortedIssues(r).map((i, k) => (
                <li key={k} className="rounded-lg border border-gray-200 p-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone={SEVERITY[i.severity]?.tone}>{SEVERITY[i.severity]?.label || i.severity}</Badge>
                    <span className="text-sm font-medium text-gray-900">{i.title}</span>
                  </div>
                  <p className="mt-1 text-sm text-gray-600">{i.detail}</p>
                </li>
              ))}
            </ul>
          </Section>
        )}

        {done && r.improvements?.length > 0 && (
          <Section icon={ListChecks} title="How to do better next time" tone="text-amber-800">
            <ol className="space-y-2">
              {r.improvements.map((t, k) => (
                <li key={k} className="flex gap-3 text-sm text-gray-700">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-amber-100 text-xs font-semibold text-amber-800">{k + 1}</span>
                  {t}
                </li>
              ))}
            </ol>
          </Section>
        )}

        {done && r.strengths?.length > 0 && (
          <Section icon={ThumbsUp} title="What went well" tone="text-emerald-700">
            <ul className="space-y-1.5">
              {r.strengths.map((t, k) => (
                <li key={k} className="flex gap-2 text-sm text-gray-700"><CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0 text-emerald-500" aria-hidden />{t}</li>
              ))}
            </ul>
          </Section>
        )}

        {photos.length > 0 && (
          <Section icon={ImageIcon} title={`Photos (${photos.length})`} tone="text-gray-900">
            <div className="grid grid-cols-4 sm:grid-cols-6 gap-2">
              {photos.map((u) => (
                <a key={u} href={u} target="_blank" rel="noreferrer" className="block aspect-square overflow-hidden rounded-md border border-gray-200 hover:opacity-90">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={u} alt="Patient photo" loading="lazy" className="h-full w-full object-cover" />
                </a>
              ))}
            </div>
          </Section>
        )}
      </div>
    </Modal>
  );
}

function StatCard({ label, value, hint, tone = "text-gray-900" }) {
  return (
    <div className="bg-white border border-gray-200 rounded-xl p-4">
      <p className="text-xs text-gray-500">{label}</p>
      <div className={`mt-1 text-2xl font-semibold tabular-nums ${tone}`}>{value}</div>
      {hint && <p className="mt-1 text-xs text-gray-400">{hint}</p>}
    </div>
  );
}

export default function AiReviewPage() {
  const toast = useToast();
  const [data, setData] = useState(null);
  const [err, setErr] = useState(null);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [filter, setFilter] = useState("");
  const [rerunId, setRerunId] = useState(null);
  const [openId, setOpenId] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setErr(null);
    try {
      const qs = new URLSearchParams({ page, limit: pageSize, ...(filter && { rating: filter }) });
      const res = await fetch(`/api/super-admin/ai-review?${qs}`);
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.message || json.error || "Failed to load");
      setData(json);
    } catch (e) {
      setErr(e.message);
    } finally {
      setLoading(false);
    }
  }, [page, pageSize, filter]);

  useEffect(() => { load(); }, [load]);

  // Reviews run in the background on OpenAI; refresh every minute while any are in progress.
  const counts = Object.fromEntries((data?.stats || []).map((s) => [s._id, s.n]));
  const inProgress = (counts.processing || 0) > 0;
  useEffect(() => {
    if (!inProgress) return;
    const t = setInterval(load, 60_000);
    return () => clearInterval(t);
  }, [inProgress, load]);

  const post = async (body) => {
    const res = await fetch("/api/super-admin/ai-review", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    return res.json();
  };

  const rerun = async (patientId) => {
    setRerunId(patientId);
    try {
      const j = await post({ patientId });
      if (!j.success || j.result?.error) throw new Error(j.message || j.result?.error || "Failed");
      toast.success("Review started. Results arrive in a few minutes.");
      await load();
    } catch (e) {
      toast.error(e.message);
    } finally {
      setRerunId(null);
    }
  };

  const reviewed = [1, 2, 3, 4, 5].reduce((a, k) => a + (counts[k] || 0), 0);
  const avg = reviewed ? [1, 2, 3, 4, 5].reduce((a, k) => a + k * (counts[k] || 0), 0) / reviewed : 0;
  const poor = (counts[1] || 0) + (counts[2] || 0);
  const open = data?.rows?.find((r) => r._id === openId);
  const filterCount = (v) => (v === "" ? null : v === "waiting" ? data?.waiting ?? 0 : counts[v === "processing" || v === "failed" ? v : Number(v)] || 0);

  return (
    <div className="flex min-h-screen">
      <SuperAdminSidebar />
      <main className="flex-1 min-w-0 px-4 pt-16 pb-6 sm:px-6 lg:px-8 lg:py-7">
        <div className="max-w-[1300px] space-y-5">
          <header className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
            <div>
              <h1 className="text-xl font-semibold tracking-tight text-gray-900">AI review</h1>
              <p className="mt-1 max-w-3xl text-sm text-gray-500">
                The AI checks the photos of every hair transplant done from 1 Dec 2026, gives it 1 to 5 stars and lists what went wrong. New cases are checked automatically when the patient is closed with photos. For older cases, click “Start review” on the right.
              </p>
            </div>
          </header>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <StatCard label="Cases reviewed" value={reviewed} hint={data?.today ? `Started today: ${data.today.used} of ${data.today.limit} allowed` : null} />
            <StatCard
              label="Average rating"
              value={<span className="flex items-center gap-2">{avg ? avg.toFixed(1) : "—"} {avg > 0 && <Stars value={Math.round(avg)} />}</span>}
              hint={avg ? RATING[Math.round(avg)]?.label : null}
            />
            <StatCard label="Poor cases (1–2★)" value={poor} tone={poor ? "text-rose-700" : "text-gray-900"} hint={poor ? "Check these first" : null} />
            <StatCard label="Not started" value={data?.waiting ?? "—"} hint={inProgress ? `${counts.processing} being reviewed now` : "Start them one by one"} />
          </div>

          <section className="bg-white border border-gray-200 rounded-xl overflow-hidden">
            <div className="flex flex-wrap gap-1.5 px-4 py-3 border-b border-gray-100" role="group" aria-label="Filter by rating">
              {FILTERS.map((f) => {
                const n = filterCount(f.value);
                const active = filter === f.value;
                return (
                  <button
                    key={f.value}
                    type="button"
                    aria-pressed={active}
                    onClick={() => { setFilter(f.value); setPage(1); }}
                    className={`h-8 px-3 rounded-full text-[13px] font-medium border transition-colors ${active ? "bg-indigo-600 border-indigo-600 text-white" : "bg-white border-gray-200 text-gray-600 hover:bg-gray-50"}`}
                  >
                    {f.label}{n != null && <span className={`ml-1.5 tabular-nums ${active ? "text-indigo-100" : "text-gray-400"}`}>{n}</span>}
                  </button>
                );
              })}
            </div>

            {err ? (
              <ErrorState description={err} onRetry={load} />
            ) : loading && !data ? (
              <div className="p-5 space-y-3">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-12" />)}</div>
            ) : !data?.rows?.length ? (
              <EmptyState icon={Sparkles} title="No reviews here yet" description="A case appears here once it is closed and has photos." />
            ) : (
              <div className={table.wrap}>
                <table className={table.table}>
                  <thead className={table.thead}>
                    <tr>
                      <th className={table.th}>Patient</th>
                      <th className={table.th}>Surgery date</th>
                      <th className={table.th}>Doctor</th>
                      <th className={table.th}>Rating</th>
                      <th className={table.th}>Main problem</th>
                      <th className={table.th}><span className="sr-only">Open</span></th>
                    </tr>
                  </thead>
                  <tbody className={table.tbody}>
                    {data.rows.map((r) => {
                      const p = r.patient || {};
                      const issues = r.status === "done" ? sortedIssues(r) : [];
                      return (
                        <tr key={r._id} className={`${table.tr} cursor-pointer`} onClick={() => setOpenId(r._id)}>
                          <td className={table.td}>
                            <p className="font-medium text-gray-900">{p.personal?.name || "Unknown"}</p>
                            <p className="text-xs text-gray-400">{p.personal?.branch || "—"}</p>
                          </td>
                          <td className={table.td}>{fmtDate(p.surgery?.surgeryDate)}</td>
                          <td className={`${table.td} max-w-[160px] truncate`}>{doctorsOf(p) || "—"}</td>
                          <td className={table.td}><RatingCell r={r} /></td>
                          <td className="px-4 py-2.5 text-gray-700 min-w-[220px] max-w-[360px]">
                            {r.status === "failed" ? (
                              <span className="text-rose-600 text-[13px] line-clamp-1">{r.error}</span>
                            ) : issues[0] ? (
                              <div className="flex items-center gap-2">
                                <span className={`h-2 w-2 shrink-0 rounded-full ${SEVERITY[issues[0].severity]?.dot || "bg-gray-400"}`} aria-hidden />
                                <span className="text-[13px] line-clamp-1">{issues[0].title}</span>
                                {issues.length > 1 && <span className="text-xs text-gray-400 shrink-0">+{issues.length - 1} more</span>}
                              </div>
                            ) : r.status === "done" ? (
                              <span className="text-[13px] text-emerald-600">No problems found</span>
                            ) : (
                              <span className="text-gray-400">—</span>
                            )}
                          </td>
                          <td className={`${table.td} text-right`}>
                            {r.status === "waiting" || r.status === "failed" ? (
                              <Button size="sm" variant="primary" icon={Sparkles} loading={rerunId === p._id} disabled={!!rerunId} onClick={(e) => { e.stopPropagation(); rerun(p._id); }}>
                                {r.status === "failed" ? "Try again" : "Start review"}
                              </Button>
                            ) : (
                              <Button size="sm" variant="ghost" onClick={(e) => { e.stopPropagation(); setOpenId(r._id); }}>{r.status === "done" ? "View report" : "View"}</Button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {data?.total > 0 && (
              <Pagination page={page} pageSize={pageSize} total={data.total} onPage={setPage} onPageSize={(n) => { setPageSize(n); setPage(1); }} loading={loading} />
            )}
          </section>
        </div>
      </main>

      {open && <ReportModal r={open} onClose={() => setOpenId(null)} onRerun={rerun} busy={rerunId === open.patient?._id} />}
    </div>
  );
}
