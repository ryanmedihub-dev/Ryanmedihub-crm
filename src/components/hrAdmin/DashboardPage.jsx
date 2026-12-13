"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Plus, FileCheck2, CircleCheck } from "lucide-react";
import { Page, PageHeader, Panel, Button, Badge, Input, ErrorState, Skeleton, table } from "@/components/ui";
import StatCard from "@/components/dashboard/StatCard";
import { useToast } from "@/components/Toast";
import StartOnboardingModal from "./StartOnboardingModal";
import { ONBOARDING_STATUS, progressTone, fmtDate, timeAgo } from "./statusStyles";

const PERIODS = [["today", "Today"], ["7d", "7 days"], ["30d", "30 days"], ["month", "This month"], ["custom", "Custom"]];
const STORE_KEY = "hr-admin-dashboard-period";
const istDay = (d = new Date()) => d.toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });

function rangeFor(p, custom) {
  const today = istDay();
  const back = (n) => istDay(new Date(Date.now() - n * 86_400_000));
  if (p === "today") return { from: today, to: today };
  if (p === "7d") return { from: back(6), to: today };
  if (p === "30d") return { from: back(29), to: today };
  if (p === "custom" && custom.from && custom.to) return custom;
  return { from: `${today.slice(0, 8)}01`, to: today };
}

function readStored() {
  try {
    return JSON.parse(localStorage.getItem(STORE_KEY) || "null") || { period: "month", custom: { from: "", to: "" } };
  } catch {
    return { period: "month", custom: { from: "", to: "" } };
  }
}

function AttentionRow({ group, row, onAction, busy }) {
  const href = {
    review: `/hr-admin/onboarding/${row._id}`,
    offer: `/hr-admin/employees/${row._id}?tab=offer`,
  }[group.key];
  return (
    <li className="flex items-center gap-3 px-5 py-2.5">
      <div className="min-w-0 flex-1">
        <p className="text-sm text-gray-900 truncate">
          {group.key === "start" || group.key === "offer"
            ? row.name
            : <Link href={row.kind === "offer" ? `/hr-admin/employees/${row.employeeId}?tab=offer` : `/hr-admin/onboarding/${row._id}`} className="hover:text-indigo-700">{row.name}</Link>}
          {row.designation && <span className="text-gray-500"> · {row.designation}</span>}
        </p>
        {group.key === "expiring" && row.expiresAt && (
          <p className="text-xs text-rose-600">{new Date(row.expiresAt) < new Date() ? "Link expired" : `Link expires ${fmtDate(row.expiresAt)}`}</p>
        )}
        {group.key === "mail" && <p className="text-xs text-rose-600 truncate" title={row.error}>{row.kind === "offer" ? "Offer letter" : "Upload link"}: {row.error || "failed"}</p>}
      </div>
      {href ? (
        <Button size="sm" href={href}>{group.action}</Button>
      ) : (
        <Button size="sm" loading={busy} onClick={() => onAction(group, row)}>{group.action}</Button>
      )}
    </li>
  );
}

function Funnel({ funnel }) {
  const top = funnel[0]?.n || 0;
  return (
    <>
    <ol className="space-y-3">
      {funnel.map((s, i) => {
        const prev = i ? funnel[i - 1].n : null;
        const conv = prev ? Math.round((s.n / prev) * 100) : null;
        return (
          <li key={s.stage}>
            <div className="flex items-baseline justify-between text-sm">
              <span className="text-gray-700">{s.stage}</span>
              <span className="tabular-nums">
                <span className="font-medium text-gray-900">{s.n}</span>
                {conv !== null && <span className="ml-2 text-xs text-gray-500">{conv}%</span>}
              </span>
            </div>
            <div className="mt-1 h-2 rounded-full bg-gray-100 overflow-hidden" aria-hidden>
              <div className="h-full rounded-full bg-indigo-600" style={{ width: `${top ? Math.max(2, (s.n / top) * 100) : 0}%`, opacity: 1 - i * 0.12 }} />
            </div>
          </li>
        );
      })}
    </ol>
    <p className="mt-3 text-xs text-gray-500">Candidates added in the period, followed through each stage.</p>
    </>
  );
}

export default function DashboardPage() {
  const toast = useToast();
  const [{ period, custom }, setPeriodState] = useState({ period: "month", custom: { from: "", to: "" } });
  const [ready, setReady] = useState(false);
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [busyRow, setBusyRow] = useState(null);
  const [onboardFor, setOnboardFor] = useState(null);
  const reqId = useRef(0);

  useEffect(() => { setPeriodState(readStored()); setReady(true); }, []);
  const setPeriod = (next) => {
    setPeriodState(next);
    try { localStorage.setItem(STORE_KEY, JSON.stringify(next)); } catch { /* private mode */ }
  };

  const { from, to } = rangeFor(period, custom);
  const load = useCallback(async () => {
    const id = ++reqId.current;
    setLoading(true);
    setError("");
    try {
      const res = await fetch(`/api/hr-admin/dashboard?from=${from}&to=${to}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.message || json.error || "Couldn't load the dashboard");
      if (id === reqId.current) setData(json);
    } catch (e) {
      if (id === reqId.current) setError(e.message);
    } finally {
      if (id === reqId.current) setLoading(false);
    }
  }, [from, to]);
  useEffect(() => { if (ready) load(); }, [ready, load]);

  async function onAction(group, row) {
    if (group.key === "start") return setOnboardFor(row.candidate);
    setBusyRow(`${group.key}:${row._id}`);
    try {
      const url = row.kind === "offer"
        ? `/api/hr-admin/employees/${row.employeeId}/offer-letter/${row._id}/resend`
        : `/api/hr-admin/onboarding/${row._id}/resend-link`;
      const res = await fetch(url, { method: "POST" });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.message || "Couldn't send");
      if (json.mail?.ok) toast.success(`Sent to ${json.mail.to}`);
      else toast.warning(json.mail?.error || "The email could not be sent", "Not sent");
      load();
    } catch (e) {
      toast.error(e.message);
    } finally {
      setBusyRow(null);
    }
  }

  const k = data?.kpis;
  const todayLabel = new Date().toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" });

  return (
    <Page>
      <PageHeader
        title="HR overview"
        description={todayLabel}
        actions={
          <>
            <Button icon={FileCheck2} href="/hr-admin/onboarding">Onboarding</Button>
            <Button variant="primary" icon={Plus} href="/hr-admin/candidates?add=1">Add candidate</Button>
          </>
        }
      />

      <div className="flex flex-wrap items-center gap-2 mb-5">
        <div role="group" aria-label="Period" className="inline-flex flex-wrap gap-1 p-1 bg-gray-100 rounded-lg">
          {PERIODS.map(([v, l]) => (
            <button key={v} type="button" aria-pressed={period === v} onClick={() => setPeriod({ period: v, custom })}
              className={`h-8 px-3 rounded-md text-[13px] font-medium transition-colors ${period === v ? "bg-white text-gray-900 shadow-xs" : "text-gray-600 hover:text-gray-900"}`}>
              {l}
            </button>
          ))}
        </div>
        {period === "custom" && (
          <>
            <Input type="date" aria-label="From" className="w-40" value={custom.from} onChange={(e) => setPeriod({ period, custom: { ...custom, from: e.target.value } })} />
            <Input type="date" aria-label="To" className="w-40" value={custom.to} onChange={(e) => setPeriod({ period, custom: { ...custom, to: e.target.value } })} />
          </>
        )}
        <span className="text-xs text-gray-500 tabular-nums">{fmtDate(from)} – {fmtDate(to)}</span>
      </div>

      {error ? (
        <Panel><ErrorState description={error} onRetry={load} /></Panel>
      ) : (
        <>
          <div className={`grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3 mb-6 ${loading && data ? "opacity-60" : ""}`}>
            {!k ? Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-[92px] rounded-xl" />) : (
              <>
                <StatCard title="Candidates interviewed" value={k.interviewed.value} trend={k.interviewed.trend} subtitle="vs previous period" href="/hr-admin/candidates" />
                <StatCard title="Selected" value={k.selected.value} trend={k.selected.trend} subtitle="vs previous period" href="/hr-admin/candidates/selected" />
                <StatCard title="Onboarding in progress" value={k.inProgress.value} subtitle="Right now" href="/hr-admin/onboarding" />
                <StatCard title="Documents awaiting review" value={k.awaitingReview.value} subtitle="Right now" href="/hr-admin/onboarding?status=DOCS_SUBMITTED" />
                <StatCard title="Employees created" value={k.employeesCreated.value} trend={k.employeesCreated.trend} subtitle="vs previous period" href="/hr-admin/employees?sort=newest" />
                <StatCard title="Offer letters issued" value={k.offersIssued.value} trend={k.offersIssued.trend} subtitle="vs previous period" href="/hr-admin/offer-letters" />
              </>
            )}
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_380px] gap-6 items-start">
            <div className="space-y-6 min-w-0">
              <Panel title="Needs your attention" flush>
                {!data ? <div className="p-5 space-y-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-10" />)}</div>
                  : data.attention.length === 0 ? (
                    <div className="flex items-center gap-3 px-5 py-8 text-sm text-gray-600">
                      <CircleCheck className="w-5 h-5 text-emerald-600" aria-hidden />You&apos;re all caught up.
                    </div>
                  ) : data.attention.map((g) => (
                    <section key={g.key} className="border-b border-gray-100 last:border-0">
                      <h3 className="flex items-center justify-between px-5 pt-3.5 pb-1 text-xs font-medium uppercase tracking-wide text-gray-500">
                        {g.title}
                        <span className="tabular-nums normal-case tracking-normal text-gray-900">{g.total}{g.more ? "+" : ""}</span>
                      </h3>
                      <ul className="pb-1.5">
                        {g.rows.map((r) => <AttentionRow key={`${g.key}:${r._id}`} group={g} row={r} onAction={onAction} busy={busyRow === `${g.key}:${r._id}`} />)}
                      </ul>
                    </section>
                  ))}
              </Panel>

              <Panel title="Onboarding pipeline" actions={<Link href="/hr-admin/onboarding" className="text-[13px] text-indigo-700 hover:underline">View all</Link>} flush>
                {!data ? <div className="p-5"><Skeleton className="h-32" /></div> : data.pipeline.length === 0 ? (
                  <p className="px-5 py-8 text-sm text-gray-500">No one is onboarding right now.</p>
                ) : (
                  <div className={table.wrap}>
                    <table className={table.table}>
                      <thead className={table.thead}>
                        <tr><th className={table.th}>Name</th><th className={table.th}>Documents</th><th className={table.th}>Status</th><th className={table.th}>Updated</th></tr>
                      </thead>
                      <tbody className={table.tbody}>
                        {data.pipeline.map((o) => {
                          const st = ONBOARDING_STATUS[o.status];
                          return (
                            <tr key={o._id} className={table.tr}>
                              <td className={table.td}>
                                <Link href={`/hr-admin/onboarding/${o._id}`} className="font-medium text-gray-900 hover:text-indigo-700">{o.name}</Link>
                                <div className="text-xs text-gray-500">{o.designation || "—"}</div>
                              </td>
                              <td className={table.td}><Badge tone={progressTone(o.progress)}>{o.progress.done}/{o.progress.required}</Badge></td>
                              <td className={table.td}><Badge tone={st?.tone}>{st?.label || o.status}</Badge></td>
                              <td className={table.td}>{timeAgo(o.updatedAt)}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </Panel>
            </div>

            <aside className="space-y-6">
              <Panel title="Hiring funnel">{!data ? <Skeleton className="h-48" /> : <Funnel funnel={data.funnel} />}</Panel>
              <Panel title="Recent activity">
                {!data ? <Skeleton className="h-40" /> : data.activity.length === 0 ? <p className="text-sm text-gray-500">No activity yet.</p> : (
                  <ol className="space-y-3">
                    {data.activity.map((a, i) => (
                      <li key={i} className="text-sm">
                        <p className="text-gray-900">
                          <span className="font-medium">{a.by}</span> · {a.action.charAt(0).toLowerCase() + a.action.slice(1)}
                          {a.subject && <> for <Link href={`/hr-admin/onboarding/${a.onboardingId}`} className="text-indigo-700 hover:underline">{a.subject}</Link></>}
                        </p>
                        <p className="text-xs text-gray-500">{timeAgo(a.at)}</p>
                      </li>
                    ))}
                  </ol>
                )}
              </Panel>
            </aside>
          </div>
        </>
      )}

      {onboardFor && <StartOnboardingModal candidate={onboardFor} onClose={() => { setOnboardFor(null); load(); }} />}
    </Page>
  );
}
