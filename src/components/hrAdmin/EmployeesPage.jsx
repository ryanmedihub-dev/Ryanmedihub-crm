"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Search, X, Download, UserCheck, FileSignature, Link2, FilePlus2 } from "lucide-react";
import { Page, PageHeader, Panel, Input, Badge, Button, EmptyState, ErrorState, Skeleton, Pagination, table } from "@/components/ui";
import SmartSelect from "@/components/ui/SmartSelect";
import { useToast } from "@/components/Toast";
import { useDebounced } from "@/lib/useDebounced";
import { ALL_BRANCHES } from "@/lib/branches";
import { exportWorkbook, fetchAllPages } from "@/lib/exportToExcel";
import RequestDocumentsModal from "./RequestDocumentsModal";
import { progressTone, fmtDate, initials } from "./statusStyles";

const EMPTY = { branch: "", designation: "", status: "active", documents: "", offer: "", sort: "name" };
const URL_KEYS = ["branch", "designation", "status", "documents", "offer", "sort"];
const sel = "h-9 pl-3 pr-8 text-sm text-gray-700 bg-white border border-gray-200 rounded-lg shadow-xs hover:border-gray-300";
const istDay = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });

function DocsCell({ e }) {
  if (!e.progress?.required) return <Badge tone="gray">Not requested</Badge>;
  return <Badge tone={progressTone(e.progress)}><span className="tabular-nums">{e.progress.done}/{e.progress.required}</span></Badge>;
}

export default function EmployeesPage() {
  const toast = useToast();
  const [f, setF] = useState(EMPTY);
  const [q, setQ] = useState("");
  const [ready, setReady] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [requestFor, setRequestFor] = useState(null);
  const [copying, setCopying] = useState(null);
  const [exporting, setExporting] = useState(false);
  const reqId = useRef(0);
  const search = useDebounced(q, 300);

  // Deep links from the dashboard / offer letters KPIs (?documents=complete&offer=not_issued …).
  useEffect(() => {
    const sp = new URLSearchParams(window.location.search);
    const next = { ...EMPTY };
    for (const k of URL_KEYS) if (sp.get(k)) next[k] = sp.get(k);
    if (sp.get("docs")) next.documents = sp.get("docs");
    if (next.offer === "none") next.offer = "not_issued";
    setF(next);
    setReady(true);
  }, []);

  const params = useCallback((extra = {}) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries({ ...f, search: search.trim(), ...extra })) if (v) p.set(k, v);
    return p;
  }, [f, search]);

  const load = useCallback(async () => {
    const id = ++reqId.current;
    setLoading(true);
    setError("");
    try {
      const res = await fetch(`/api/hr-admin/employees?${params({ page, pageSize })}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.message || json.error || "Couldn't load employees");
      if (id === reqId.current) setData(json);
    } catch (e) {
      if (id === reqId.current) setError(e.message);
    } finally {
      if (id === reqId.current) setLoading(false);
    }
  }, [params, page, pageSize]);
  useEffect(() => { if (ready) load(); }, [ready, load]);

  const set = (k) => (e) => { setF((x) => ({ ...x, [k]: e.target.value })); setPage(1); };
  const filtered = !!q || URL_KEYS.some((k) => f[k] !== EMPTY[k]);

  async function copyLink(e) {
    setCopying(e._id);
    try {
      const res = await fetch(`/api/hr-admin/onboarding/${e.onboarding}/resend-link`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ send: false }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.mail?.link) throw new Error(json.message || "Couldn't create a link");
      try {
        await navigator.clipboard.writeText(json.mail.link);
        toast.success("New upload link copied. The previous link no longer works.");
      } catch {
        window.prompt("Copy the upload link:", json.mail.link);
      }
    } catch (err) {
      toast.error(err.message);
    } finally {
      setCopying(null);
    }
  }

  async function exportExcel() {
    setExporting(true);
    try {
      const { rows, truncated } = await fetchAllPages((p, limit) => `/api/hr-admin/employees?${params({ page: p, pageSize: limit })}`, "rows", { limit: 100 });
      await exportWorkbook({
        filename: `Employees_${istDay()}.xlsx`,
        books: false,
        sheets: [{
          name: "Employees",
          rows: rows.map((e) => ({
            Name: e.name, "Employee ID": e.employeeId || "", Designation: e.role, Branch: e.branch, Phone: e.phone || "", Email: e.email || "",
            Joined: e.dateOfJoining ? new Date(e.dateOfJoining) : "",
            Documents: e.progress?.required ? `${e.progress.done}/${e.progress.required}` : "Not requested",
            "Offer letter": e.offerLetterIssuedAt ? new Date(e.offerLetterIssuedAt) : "Not issued",
            Status: e.isactive ? "Active" : "Inactive",
          })),
        }],
      });
      if (truncated) toast.warning("The export was cut off at 5,000 rows. Narrow the filters to get the rest.");
    } catch {
      toast.error("Couldn't export employees");
    } finally {
      setExporting(false);
    }
  }

  const rows = data?.rows || [];

  return (
    <Page>
      <PageHeader
        title="Employees"
        description="Everyone on the team, with their documents and offer letter status."
        actions={
          <>
            <Button icon={Download} loading={exporting} disabled={!data?.total} onClick={exportExcel}>Export</Button>
            <Button variant="primary" icon={UserCheck} href="/hr-admin/candidates/selected">Add from candidates</Button>
          </>
        }
      />

      <Panel flush>
        <div className="flex flex-wrap items-center gap-2 px-4 py-3 border-b border-gray-100">
          <div className="relative w-full sm:w-64">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" aria-hidden />
            <Input aria-label="Search employees" placeholder="Name, phone, email or ID" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} className="pl-9" />
          </div>
          <SmartSelect aria-label="Branch" value={f.branch} onChange={set("branch")} className={sel}>
            <option value="">All branches</option>
            {ALL_BRANCHES.map((b) => <option key={b} value={b}>{b}</option>)}
          </SmartSelect>
          <SmartSelect aria-label="Designation" value={f.designation} onChange={set("designation")} className={sel}>
            <option value="">All designations</option>
            {(data?.designations || []).map((d) => <option key={d} value={d}>{d}</option>)}
          </SmartSelect>
          <SmartSelect aria-label="Status" value={f.status} onChange={set("status")} className={sel}>
            <option value="">Active and inactive</option>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
          </SmartSelect>
          <SmartSelect aria-label="Documents" value={f.documents} onChange={set("documents")} className={sel}>
            <option value="">Documents: any</option>
            <option value="complete">Complete</option>
            <option value="incomplete">Incomplete</option>
            <option value="none">Not requested</option>
          </SmartSelect>
          <SmartSelect aria-label="Offer letter" value={f.offer} onChange={set("offer")} className={sel}>
            <option value="">Offer letter: any</option>
            <option value="issued">Issued</option>
            <option value="not_issued">Not issued</option>
          </SmartSelect>
          <SmartSelect aria-label="Sort" value={f.sort} onChange={set("sort")} className={sel}>
            <option value="name">Sort: name</option>
            <option value="employeeId">Sort: employee ID</option>
            <option value="dateOfJoining">Sort: joining date</option>
            <option value="newest">Sort: newest</option>
          </SmartSelect>
          {filtered && <Button variant="ghost" size="sm" icon={X} onClick={() => { setF(EMPTY); setQ(""); setPage(1); }}>Clear</Button>}
        </div>

        {error ? (
          <ErrorState description={error} onRetry={load} />
        ) : !loading && rows.length === 0 ? (
          <EmptyState title={filtered ? "No employees match" : "No employees yet"} description={filtered ? "Try clearing a filter." : undefined} />
        ) : (
          <div className={`${table.wrap} max-h-[calc(100dvh-17rem)]`}>
            <table className={table.table}>
              <thead className={table.thead}>
                <tr>
                  <th className={table.th}>Employee</th>
                  <th className={table.th}>Employee ID</th>
                  <th className={table.th}>Designation</th>
                  <th className={table.th}>Branch</th>
                  <th className={table.th}>Joined</th>
                  <th className={table.th}>Documents</th>
                  <th className={table.th}>Offer letter</th>
                  <th className={table.th}>Status</th>
                  <th className={table.th}><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody className={table.tbody}>
                {loading && !data
                  ? Array.from({ length: 8 }, (_, i) => (
                      <tr key={i}>{Array.from({ length: 9 }, (_, j) => <td key={j} className={table.td}><Skeleton className="h-4 w-full max-w-24" /></td>)}</tr>
                    ))
                  : rows.map((e) => (
                      <tr key={e._id} className={`${table.tr} ${loading ? "opacity-60" : ""}`}>
                        <td className={table.td}>
                          <div className="flex items-center gap-2.5">
                            <span className="size-8 shrink-0 grid place-items-center rounded-full bg-indigo-50 text-indigo-700 text-xs font-semibold" aria-hidden>{initials(e.name)}</span>
                            <div className="min-w-0">
                              <Link href={`/hr-admin/employees/${e._id}`} className="font-medium text-gray-900 hover:text-indigo-700">{e.name}</Link>
                              <div className="text-xs text-gray-500 tabular-nums">{e.phone || "—"}</div>
                            </div>
                          </div>
                        </td>
                        <td className={`${table.td} tabular-nums`}>{e.employeeId || <span className="text-gray-400">—</span>}</td>
                        <td className={table.td}>{e.role}</td>
                        <td className={table.td}>{e.branch}</td>
                        <td className={table.td}>{e.dateOfJoining ? fmtDate(e.dateOfJoining) : <span className="text-gray-400">—</span>}</td>
                        <td className={table.td}><DocsCell e={e} /></td>
                        <td className={table.td}>
                          {e.offerLetterIssuedAt ? <span className="text-gray-900">Issued {fmtDate(e.offerLetterIssuedAt)}</span> : <span className="text-gray-500">Not issued</span>}
                        </td>
                        <td className={table.td}><Badge tone={e.isactive ? "green" : "gray"}>{e.isactive ? "Active" : "Inactive"}</Badge></td>
                        <td className={`${table.td} text-right`}>
                          <div className="inline-flex items-center gap-1">
                            {e.onboarding ? (
                              e.onboardingStatus !== "CANCELLED" && e.progress?.done < e.progress?.required && (
                                <Button size="icon-sm" variant="ghost" aria-label={`Copy upload link for ${e.name}`} title="Copy upload link" loading={copying === e._id} onClick={() => copyLink(e)}>
                                  {copying !== e._id && <Link2 className="w-4 h-4" aria-hidden />}
                                </Button>
                              )
                            ) : (
                              <Button size="icon-sm" variant="ghost" aria-label={`Request documents from ${e.name}`} title="Request documents" disabled={!e.email} onClick={() => setRequestFor(e)}>
                                <FilePlus2 className="w-4 h-4" aria-hidden />
                              </Button>
                            )}
                            <Button size="sm" variant="ghost" icon={FileSignature} href={`/hr-admin/employees/${e._id}?tab=offer`}>Offer letter</Button>
                            <Button size="sm" href={`/hr-admin/employees/${e._id}`}>Open</Button>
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

      {requestFor && (
        <RequestDocumentsModal employee={requestFor} onClose={() => setRequestFor(null)} onDone={() => { setRequestFor(null); load(); }} />
      )}
    </Page>
  );
}
