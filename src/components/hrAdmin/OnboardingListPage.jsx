"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Search, X } from "lucide-react";
import { Page, PageHeader, Panel, Input, Badge, Button, EmptyState, ErrorState, Skeleton, Pagination, table } from "@/components/ui";
import SmartSelect from "@/components/ui/SmartSelect";
import { useDebounced } from "@/lib/useDebounced";
import { ALL_BRANCHES } from "@/lib/branches";
import { ONBOARDING_STATUS, fmtDate, fmtDateTime, daysUntil } from "./statusStyles";

const TABS = [
  ["active", "Active"], ["DOCS_PENDING", "Docs pending"], ["DOCS_SUBMITTED", "Docs submitted"],
  ["EMPLOYEE_CREATED", "Employee created"], ["OFFER_ISSUED", "Offer issued"], ["CANCELLED", "Cancelled"],
];
const sel = "h-9 pl-3 pr-8 text-sm text-gray-700 bg-white border border-gray-200 rounded-lg shadow-xs hover:border-gray-300";

function LinkExpiry({ row }) {
  if (["CANCELLED", "OFFER_ISSUED"].includes(row.status) || !row.tokenExpiresAt) return <span className="text-gray-400">—</span>;
  const d = daysUntil(row.tokenExpiresAt);
  if (d <= 0) return <span className="text-rose-600">Expired</span>;
  return <span className={d <= 2 ? "text-rose-600" : "text-gray-700"}>{d === 1 ? "1 day left" : `${d} days left`}</span>;
}

function LastMail({ mail }) {
  if (!mail) return <span className="text-gray-400">—</span>;
  if (!mail.ok) return <span className="text-rose-600" title={mail.error}>Failed · {fmtDateTime(mail.sentAt)}</span>;
  return <span className="text-gray-700">{fmtDateTime(mail.sentAt)}</span>;
}

function Progress({ p }) {
  if (!p?.required) return <span className="text-gray-400">—</span>;
  return (
    <span className="inline-flex items-center gap-2">
      <span className="w-14 h-1.5 rounded-full bg-gray-100 overflow-hidden" aria-hidden>
        <span className="block h-full bg-indigo-600 rounded-full" style={{ width: `${(p.done / p.required) * 100}%` }} />
      </span>
      <span className="tabular-nums text-gray-900">{p.done}/{p.required}</span>
      {p.rejected > 0 && <span className="w-1.5 h-1.5 rounded-full bg-rose-500" title={`${p.rejected} rejected`} aria-label={`${p.rejected} rejected`} />}
    </span>
  );
}

export default function OnboardingListPage() {
  const router = useRouter();
  const [status, setStatus] = useState("active");
  const [search, setSearch] = useState("");
  const [branch, setBranch] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const reqId = useRef(0);
  const q = useDebounced(search, 300);

  const load = useCallback(async () => {
    const id = ++reqId.current;
    setLoading(true);
    setError("");
    const p = new URLSearchParams({ status, page, pageSize });
    if (q.trim()) p.set("search", q.trim());
    if (branch) p.set("branch", branch);
    try {
      const res = await fetch(`/api/hr-admin/onboarding?${p}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.message || json.error || "Couldn't load onboarding");
      if (id === reqId.current) setData(json);
    } catch (e) {
      if (id === reqId.current) setError(e.message);
    } finally {
      if (id === reqId.current) setLoading(false);
    }
  }, [status, page, pageSize, q, branch]);

  // Deep link from the dashboard: /hr-admin/onboarding?status=DOCS_SUBMITTED
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const s = new URLSearchParams(window.location.search).get("status");
    if (s) setStatus(s);
    setReady(true);
  }, []);
  useEffect(() => { if (ready) load(); }, [ready, load]);

  const rows = data?.rows || [];
  const counts = data?.counts || {};
  const filtered = !!(q.trim() || branch);
  const open = (id) => router.push(`/hr-admin/onboarding/${id}`);

  return (
    <Page>
      <PageHeader title="Onboarding" description="Selected candidates moving from documents to employee profile." />

      <div role="tablist" aria-label="Status" className="inline-flex flex-wrap gap-1 p-1 mb-4 bg-gray-100 rounded-lg">
        {TABS.map(([value, label]) => {
          const n = counts[value];
          const active = status === value;
          return (
            <button key={value} role="tab" aria-selected={active} onClick={() => { setStatus(value); setPage(1); }}
              className={`h-8 px-3 rounded-md text-[13px] font-medium transition-colors ${active ? "bg-white text-gray-900 shadow-xs" : "text-gray-600 hover:text-gray-900"}`}>
              {label}
              {n !== undefined && <span className="ml-1.5 tabular-nums text-gray-500">{n}</span>}
            </button>
          );
        })}
      </div>

      <Panel flush>
        <div className="flex flex-wrap items-center gap-2 px-4 py-3 border-b border-gray-100">
          <div className="relative w-full sm:w-72">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" aria-hidden />
            <Input aria-label="Search" placeholder="Name, phone, email or employee ID" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} className="pl-9" />
          </div>
          <SmartSelect aria-label="Branch" value={branch} onChange={(e) => { setBranch(e.target.value); setPage(1); }} className={sel}>
            <option value="">All branches</option>
            {ALL_BRANCHES.map((b) => <option key={b} value={b}>{b}</option>)}
          </SmartSelect>
          {filtered && <Button variant="ghost" size="sm" icon={X} onClick={() => { setSearch(""); setBranch(""); setPage(1); }}>Clear</Button>}
        </div>

        {error ? (
          <ErrorState description={error} onRetry={load} />
        ) : !loading && rows.length === 0 ? (
          status === "active" && !filtered ? (
            <EmptyState
              title="No one is onboarding right now"
              description="Select a candidate to start."
              action={<Button href="/hr-admin/candidates" size="sm">Go to candidates</Button>}
            />
          ) : (
            <EmptyState title="Nothing here" description={filtered ? "Try clearing a filter." : undefined} />
          )
        ) : (
          <div className={`${table.wrap} max-h-[calc(100dvh-20rem)]`}>
            <table className={table.table}>
              <thead className={table.thead}>
                <tr>
                  <th className={table.th}>Name</th>
                  <th className={table.th}>Branch</th>
                  <th className={table.th}>Documents</th>
                  <th className={table.th}>Status</th>
                  <th className={table.th}>Upload link</th>
                  <th className={table.th}>Last email</th>
                  <th className={table.th}>Updated</th>
                </tr>
              </thead>
              <tbody className={table.tbody}>
                {loading && !data
                  ? Array.from({ length: 6 }, (_, i) => (
                      <tr key={i}>{Array.from({ length: 7 }, (_, j) => <td key={j} className={table.td}><Skeleton className="h-4 w-full max-w-28" /></td>)}</tr>
                    ))
                  : rows.map((r) => {
                      const st = ONBOARDING_STATUS[r.status] || { label: r.status, tone: "gray" };
                      return (
                        <tr key={r._id} className={`${table.tr} cursor-pointer ${loading ? "opacity-60" : ""}`} onClick={() => open(r._id)}>
                          <td className={table.td}>
                            <a href={`/hr-admin/onboarding/${r._id}`} onClick={(e) => { e.preventDefault(); open(r._id); }} className="font-medium text-gray-900 hover:text-indigo-700">
                              {r.details?.name || "Unnamed"}
                            </a>
                            <div className="text-xs text-gray-500">{r.details?.designation || r.position || "—"}</div>
                          </td>
                          <td className={table.td}>{r.details?.branch || <span className="text-gray-400">—</span>}</td>
                          <td className={table.td}><Progress p={r.progress} /></td>
                          <td className={table.td}><Badge tone={st.tone}>{st.label}</Badge></td>
                          <td className={table.td}><LinkExpiry row={r} /></td>
                          <td className={table.td}><LastMail mail={r.lastMail} /></td>
                          <td className={table.td}>{fmtDate(r.updatedAt)}</td>
                        </tr>
                      );
                    })}
              </tbody>
            </table>
          </div>
        )}

        {!error && (
          <Pagination page={page} pageSize={pageSize} total={data?.total || 0} loading={loading} onPage={setPage} onPageSize={(n) => { setPageSize(n); setPage(1); }} />
        )}
      </Panel>
    </Page>
  );
}
