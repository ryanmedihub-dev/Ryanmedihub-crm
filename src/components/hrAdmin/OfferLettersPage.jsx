"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Search, X, ExternalLink, Mail, CheckCircle2, XCircle } from "lucide-react";
import { Page, PageHeader, Panel, Input, Badge, Button, EmptyState, ErrorState, Skeleton, Pagination, table } from "@/components/ui";
import SmartSelect from "@/components/ui/SmartSelect";
import { useToast } from "@/components/Toast";
import { useDebounced } from "@/lib/useDebounced";
import { ALL_BRANCHES } from "@/lib/branches";
import { fmtDate } from "./onboardingStatus";

const EMPTY = { status: "", branch: "", override: "", from: "", to: "" };
const sel = "h-9 pl-3 pr-8 text-sm text-gray-700 bg-white border border-gray-200 rounded-lg shadow-xs hover:border-gray-300";
const TONE = { ISSUED: "green", SUPERSEDED: "gray", REVOKED: "red" };

function Kpi({ label, value, href, tone }) {
  const inner = (
    <>
      <p className="text-xs text-gray-500">{label}</p>
      <p className={`mt-1 text-2xl font-semibold tabular-nums ${tone === "bad" && value ? "text-rose-600" : tone === "warn" && value ? "text-amber-700" : "text-gray-900"}`}>
        {value ?? "—"}
      </p>
    </>
  );
  const cls = "block bg-white border border-gray-200 rounded-xl px-4 py-3";
  return href ? <Link href={href} className={`${cls} hover:border-gray-300`}>{inner}</Link> : <div className={cls}>{inner}</div>;
}

export default function OfferLettersPage() {
  const toast = useToast();
  const [f, setF] = useState(EMPTY);
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [resending, setResending] = useState(null);
  const reqId = useRef(0);
  const search = useDebounced(q, 300);

  const load = useCallback(async () => {
    const id = ++reqId.current;
    setLoading(true);
    setError("");
    const p = new URLSearchParams({ page, pageSize });
    for (const [k, v] of Object.entries({ ...f, search: search.trim() })) if (v) p.set(k, v);
    try {
      const res = await fetch(`/api/hr-admin/offer-letters?${p}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.message || json.error || "Couldn't load offer letters");
      if (id === reqId.current) setData(json);
    } catch (e) {
      if (id === reqId.current) setError(e.message);
    } finally {
      if (id === reqId.current) setLoading(false);
    }
  }, [page, pageSize, search, f]);
  useEffect(() => { load(); }, [load]);

  const set = (k) => (e) => { setF((x) => ({ ...x, [k]: e.target.value })); setPage(1); };
  const filtered = !!q || Object.values(f).some(Boolean);

  async function resend(l) {
    setResending(l._id);
    try {
      const res = await fetch(`/api/hr-admin/employees/${l.employee}/offer-letter/${l._id}/resend`, { method: "POST" });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.message || "Couldn't resend");
      if (json.mail?.ok) toast.success(`Sent to ${json.mail.to}`);
      else toast.warning(json.mail?.error || "The email could not be sent", "Resend failed");
      load();
    } catch (e) {
      toast.error(e.message);
    } finally {
      setResending(null);
    }
  }

  const rows = data?.rows || [];
  const k = data?.kpis || {};

  return (
    <Page>
      <PageHeader title="Offer letters" description="Every offer letter issued, with its email status and any document overrides." />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-5">
        <Kpi label="Issued this month" value={k.issuedThisMonth} />
        <Kpi label="Overrides this month" value={k.overridesThisMonth} tone="warn" />
        <Kpi label="Email failures" value={k.emailFailures} tone="bad" />
        <Kpi label="Documents complete, no letter" value={k.completeNoLetter} tone="warn" href="/hr-admin/employees?docs=complete&offer=none" />
      </div>

      <Panel flush>
        <div className="flex flex-wrap items-center gap-2 px-4 py-3 border-b border-gray-100">
          <div className="relative w-full sm:w-64">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" aria-hidden />
            <Input aria-label="Search" placeholder="Name, employee ID or email" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} className="pl-9" />
          </div>
          <SmartSelect aria-label="Status" value={f.status} onChange={set("status")} className={sel}>
            <option value="">All statuses</option>
            <option value="ISSUED">Issued (current)</option>
            <option value="SUPERSEDED">Superseded</option>
          </SmartSelect>
          <SmartSelect aria-label="Branch" value={f.branch} onChange={set("branch")} className={sel}>
            <option value="">All branches</option>
            {ALL_BRANCHES.map((b) => <option key={b} value={b}>{b}</option>)}
          </SmartSelect>
          <SmartSelect aria-label="Override" value={f.override} onChange={set("override")} className={sel}>
            <option value="">Override: any</option>
            <option value="yes">Overrides only</option>
            <option value="no">No override</option>
          </SmartSelect>
          <Input type="date" aria-label="Issued from" value={f.from} onChange={set("from")} className="w-40" />
          <Input type="date" aria-label="Issued to" value={f.to} onChange={set("to")} className="w-40" />
          {filtered && <Button variant="ghost" size="sm" icon={X} onClick={() => { setF(EMPTY); setQ(""); setPage(1); }}>Clear</Button>}
        </div>

        {error ? (
          <ErrorState description={error} onRetry={load} />
        ) : !loading && rows.length === 0 ? (
          <EmptyState title={filtered ? "No offer letters match" : "No offer letters yet"} description={filtered ? "Try clearing a filter." : "Issue one from an employee's profile once their documents are in."} />
        ) : (
          <div className={`${table.wrap} max-h-[calc(100dvh-24rem)]`}>
            <table className={table.table}>
              <thead className={table.thead}>
                <tr>
                  <th className={table.th}>Employee</th>
                  <th className={table.th}>Designation</th>
                  <th className={table.th}>Branch</th>
                  <th className={table.thNum}>Version</th>
                  <th className={table.th}>Issued</th>
                  <th className={table.th}>Override</th>
                  <th className={table.th}>Email</th>
                  <th className={table.th}>Status</th>
                  <th className={table.th}><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody className={table.tbody}>
                {loading && !data
                  ? Array.from({ length: 6 }, (_, i) => (
                      <tr key={i}>{Array.from({ length: 9 }, (_, j) => <td key={j} className={table.td}><Skeleton className="h-4 w-full max-w-24" /></td>)}</tr>
                    ))
                  : rows.map((l) => (
                      <tr key={l._id} className={`${table.tr} ${loading ? "opacity-60" : ""}`}>
                        <td className={table.td}>
                          <Link href={`/hr-admin/employees/${l.employee}`} className="font-medium text-gray-900 hover:text-indigo-700">{l.snapshot?.name}</Link>
                          <div className="text-xs text-gray-500">{l.snapshot?.employeeId || "—"}</div>
                        </td>
                        <td className={table.td}>{l.snapshot?.designation}</td>
                        <td className={table.td}>{l.snapshot?.branch}</td>
                        <td className={table.tdNum}>v{l.version}</td>
                        <td className={table.td}>
                          {fmtDate(l.issuedAt)}
                          <div className="text-xs text-gray-500">{l.issuedBy?.name || "—"}</div>
                        </td>
                        <td className={table.td}>{l.override ? <span title={l.overrideReason}><Badge tone="amber">Override</Badge></span> : <span className="text-gray-400">—</span>}</td>
                        <td className={table.td}>
                          {!l.mail?.sentAt ? <span className="text-gray-400">Not sent</span>
                            : l.mail.ok ? <span className="inline-flex items-center gap-1 text-emerald-700"><CheckCircle2 className="w-4 h-4" aria-hidden />Sent</span>
                            : <span className="inline-flex items-center gap-1 text-rose-700" title={l.mail.error}><XCircle className="w-4 h-4" aria-hidden />Failed</span>}
                        </td>
                        <td className={table.td}><Badge tone={TONE[l.status]}>{l.status.charAt(0) + l.status.slice(1).toLowerCase()}</Badge></td>
                        <td className={`${table.td} text-right`}>
                          <div className="inline-flex items-center gap-1">
                            <a href={l.pdf?.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 h-8 px-2.5 text-[13px] text-indigo-700 rounded-lg hover:bg-indigo-50">
                              View PDF <ExternalLink className="w-3.5 h-3.5" aria-hidden />
                            </a>
                            {l.status === "ISSUED" && (
                              <Button size="sm" variant="ghost" icon={Mail} loading={resending === l._id} onClick={() => resend(l)}>Resend</Button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
              </tbody>
            </table>
          </div>
        )}
        {!error && <Pagination page={page} pageSize={pageSize} total={data?.total || 0} loading={loading} onPage={setPage} onPageSize={(n) => { setPageSize(n); setPage(1); }} />}
      </Panel>
    </Page>
  );
}
