"use client";

/*
 * PRP / GFC / Canacot / Biotin / Mesotherapy sessions: one page for admin, reception and collab.
 * The list is filtered and paged on the server (lib/prpSessions.js); the client only
 * ever holds the current page plus the period's summary.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { useSession } from "next-auth/react";
import { CheckCircle2, Clock, Download, Plus, RefreshCw, Search, Trash2, X } from "lucide-react";
import { useToast } from "@/components/Toast";
import { maskPhone } from "@/utils/phoneUtils";
import { canWriteTransaction } from "@/lib/transactionPermissions";
import { useDebounced } from "@/lib/useDebounced";
import {
  Badge, Button, ConfirmDialog, EmptyState, ErrorState, Field, Input, Modal, Pagination,
  PageHeader, Select, Skeleton, Textarea, table,
} from "@/components/ui";

const PROCEDURES = ["PRP", "GFC", "Canacot", "Biotin", "Mesotherapy"];
const METHODS = ["cash", "upi", "card", "banking", "bajaj_loan", "fibe_loan", "other"];
const methodLabel = (m) => (m || "").split("_").map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" ");

const inr = (n) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(n || 0);
const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const shift = (days) => { const d = new Date(); d.setDate(d.getDate() + days); return ymd(d); };

const PERIODS = [
  { id: "today", label: "Today", range: () => [shift(0), shift(0)] },
  { id: "yesterday", label: "Yesterday", range: () => [shift(-1), shift(-1)] },
  { id: "7d", label: "Last 7 days", range: () => [shift(-6), shift(0)] },
  { id: "month", label: "This month", range: () => { const d = new Date(); return [ymd(new Date(d.getFullYear(), d.getMonth(), 1)), shift(0)]; } },
  { id: "custom", label: "Custom" },
];

// Sessions are usually saved as a bare date (UTC midnight); a time is shown only when one was recorded.
const fmtWhen = (d) => {
  if (!d) return "—";
  const date = new Date(d);
  const day = date.toLocaleDateString("en-IN", { day: "2-digit", month: "short", timeZone: "Asia/Kolkata" });
  const dateOnly = date.getUTCHours() === 0 && date.getUTCMinutes() === 0 && date.getUTCSeconds() === 0;
  return dateOnly ? day : `${day}, ${date.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" })}`;
};

const EMPTY_ADD = {
  procedure: "PRP", sessionNumber: "", date: shift(0),
  patientSearch: "", patientId: "", patientName: "", patientPhone: "",
  isPaid: true, amount: "", discount: "", method: "cash", paymentId: "", remarks: "",
};
const EMPTY_PAY = { amount: "", discount: "", method: "cash", paymentId: "", remarks: "" };

function Segmented({ value, onChange, options, label }) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex p-0.5 rounded-lg bg-gray-100 border border-gray-200/70">
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          role="radio"
          aria-checked={value === o.id}
          onClick={() => onChange(o.id)}
          className={`h-7 px-2.5 rounded-md text-[13px] whitespace-nowrap transition-[background-color,color,box-shadow] duration-150 ${
            value === o.id ? "bg-white text-gray-900 font-medium shadow-xs ring-1 ring-gray-900/5" : "text-gray-500 hover:text-gray-900"
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export default function PrpSessionsPage({ api, description, canDelete = false, exportPrefix = "PRP_GFC" }) {
  const toast = useToast();
  const { data: session } = useSession();

  // ── filters (all applied on the server) ──
  const [period, setPeriod] = useState("today");
  const [custom, setCustom] = useState({ from: shift(0), to: shift(0) });
  const [status, setStatus] = useState("all");
  const [type, setType] = useState("all");
  const [search, setSearch] = useState("");
  const q = useDebounced(search.trim(), 300);
  const [pageSize, setPageSize] = useState(25);

  const [from, to] = period === "custom" ? [custom.from, custom.to] : PERIODS.find((p) => p.id === period).range();
  const multiDay = from !== to;

  // The page number belongs to one filter set: change any filter and it is back to 1,
  // without a second fetch.
  const filterKey = [from, to, status, type, q, pageSize].join("|");
  const [pageState, setPageState] = useState({ key: filterKey, page: 1 });
  const page = pageState.key === filterKey ? pageState.page : 1;
  const setPage = (p) => setPageState({ key: filterKey, page: p });

  // ── data ──
  const [data, setData] = useState(null); // { rows, total, summary, filteredRevenue }
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const reqId = useRef(0);

  const load = useCallback(async () => {
    if (!from || !to) return;
    const id = ++reqId.current;
    setLoading(true);
    setError("");
    try {
      const p = new URLSearchParams({ from, to, status, type, page: String(page), limit: String(pageSize) });
      if (q) p.set("q", q);
      const res = await fetch(`${api}?${p}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Could not load sessions");
      if (id !== reqId.current) return; // a newer request superseded this one
      setData(json);
    } catch (e) {
      if (id === reqId.current) setError(e.message);
    } finally {
      if (id === reqId.current) setLoading(false);
    }
  }, [api, from, to, status, type, q, page, pageSize]);

  useEffect(() => { load(); }, [load]);

  const summary = data?.summary || { total: 0, paid: 0, unpaid: 0, revenue: 0, byType: {} };
  const rows = data?.rows || [];
  const filtersOn = status !== "all" || type !== "all" || !!q;
  const clearFilters = () => { setStatus("all"); setType("all"); setSearch(""); };

  // ── add session ──
  const [addOpen, setAddOpen] = useState(false);
  const [addForm, setAddForm] = useState(EMPTY_ADD);
  const [patientResults, setPatientResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [saving, setSaving] = useState(false);
  const [addErrors, setAddErrors] = useState({});
  const setA = (patch) => setAddForm((f) => ({ ...f, ...patch }));
  const patientQ = useDebounced(addForm.patientSearch.trim(), 300);

  useEffect(() => {
    if (addForm.patientId || patientQ.length < 2) { setPatientResults([]); return; }
    let live = true;
    setSearching(true);
    fetch(`/api/patients/get-patient?search=${encodeURIComponent(patientQ)}&limit=6`)
      .then((r) => r.json())
      .then((d) => live && setPatientResults(d.patients || []))
      .catch(() => live && setPatientResults([]))
      .finally(() => live && setSearching(false));
    return () => { live = false; };
  }, [patientQ, addForm.patientId]);

  const openAdd = () => {
    setAddForm({ ...EMPTY_ADD, date: multiDay ? shift(0) : from });
    setAddErrors({});
    setAddOpen(true);
  };

  const handleAdd = async () => {
    const errs = {};
    if (!addForm.patientId && !addForm.patientName.trim()) errs.patient = "Pick a patient, or enter a walk-in name and phone.";
    if (!addForm.patientId && addForm.patientName.trim() && !addForm.patientPhone.trim()) errs.phone = "Enter the walk-in's phone number.";
    if (addForm.isPaid && !(parseFloat(addForm.amount) > 0)) errs.amount = "Enter the amount received.";
    if (!addForm.date) errs.date = "Pick the session date.";
    setAddErrors(errs);
    if (Object.keys(errs).length) return;

    setSaving(true);
    try {
      const res = await fetch(api, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          procedure: addForm.procedure,
          sessionNumber: addForm.sessionNumber ? parseInt(addForm.sessionNumber, 10) : undefined,
          patientId: addForm.patientId || null,
          patientName: addForm.patientName,
          patientPhone: addForm.patientPhone,
          date: addForm.date,
          isPaid: addForm.isPaid,
          amount: addForm.isPaid ? parseFloat(addForm.amount) : 0,
          discount: parseFloat(addForm.discount || 0),
          method: addForm.isPaid ? addForm.method : undefined,
          paymentId: addForm.paymentId,
          remarks: addForm.remarks,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Could not save the session");
      toast.success(json.message);
      setAddOpen(false);
      load();
    } catch (e) {
      toast.error(e.message);
    } finally {
      setSaving(false);
    }
  };

  // ── mark paid ──
  const [payTarget, setPayTarget] = useState(null);
  const [payForm, setPayForm] = useState(EMPTY_PAY);
  const [paying, setPaying] = useState(false);
  const [payError, setPayError] = useState("");

  const handleMarkPaid = async () => {
    if (!(parseFloat(payForm.amount) > 0)) { setPayError("Enter the amount received."); return; }
    setPaying(true);
    try {
      const res = await fetch(api, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          patientId: payTarget.patientId,
          sessionNumber: payTarget.sessionNumber,
          sessionDate: payTarget.date,
          procedure: payTarget.procedure || "PRP",
          amount: parseFloat(payForm.amount),
          discount: parseFloat(payForm.discount || 0),
          method: payForm.method,
          paymentId: payForm.paymentId,
          remarks: payForm.remarks,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Could not record the payment");
      toast.success(json.message);
      setPayTarget(null);
      load();
    } catch (e) {
      toast.error(e.message);
    } finally {
      setPaying(false);
    }
  };

  // ── delete (reception) ──
  const [delTarget, setDelTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const handleDelete = async () => {
    const row = delTarget;
    setDeleting(true);
    try {
      const res = row.status === "paid"
        ? await fetch("/api/transactions/service/delete", {
            method: "DELETE", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ transactionId: row.transactionId }),
          })
        : await fetch(api, {
            method: "DELETE", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ patientId: row.patientId, sessionId: row.sessionId }),
          });
      const json = await res.json();
      if (!res.ok || json.success === false) throw new Error(json.error || "Could not delete the session");
      toast.success("Session deleted");
      setDelTarget(null);
      load();
    } catch (e) {
      toast.error(e.message);
    } finally {
      setDeleting(false);
    }
  };

  // ── export ──
  const [exportOpen, setExportOpen] = useState(false);
  const [exportRange, setExportRange] = useState({ from: shift(0), to: shift(0) });
  const [exporting, setExporting] = useState(false);
  const handleExport = async () => {
    setExporting(true);
    try {
      const [XLSX, res] = await Promise.all([
        import("xlsx"),
        fetch(`${api}?from=${exportRange.from}&to=${exportRange.to}`),
      ]);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Could not export");
      const all = [
        ...(json.paid || []).map((r) => ({ ...r, status: "Paid" })),
        ...(json.unpaid || []).map((r) => ({ ...r, status: "Unpaid" })),
      ].sort((a, b) => new Date(a.date) - new Date(b.date));
      const sheet = all.map((r, i) => ({
        "#": i + 1,
        "Patient Name": r.patientName || "Walk-in",
        Phone: r.patientPhone || "",
        Branch: r.branch || "",
        Type: r.procedure || "PRP",
        "Session #": r.sessionNumber || "",
        Status: r.status,
        "Amount (₹)": r.status === "Paid" ? r.amount || 0 : 0,
        Method: r.method || "",
        Date: r.date ? new Date(r.date).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric", timeZone: "Asia/Kolkata" }) : "",
        Remarks: r.remarks || "",
      }));
      const ws = XLSX.utils.json_to_sheet(sheet);
      ws["!cols"] = [4, 24, 14, 12, 8, 10, 8, 12, 10, 14, 24].map((wch) => ({ wch }));
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "PRP-GFC Sessions");
      XLSX.writeFile(wb, `${exportPrefix}_${exportRange.from}_to_${exportRange.to}.xlsx`);
      setExportOpen(false);
    } catch (e) {
      toast.error(e.message);
    } finally {
      setExporting(false);
    }
  };

  const typeCount = (p) => (summary.byType?.[p]?.paid || 0) + (summary.byType?.[p]?.unpaid || 0);
  const firstLoad = loading && !data;

  return (
    <main className="flex-1 min-w-0 px-4 py-6 sm:px-6 lg:px-8 lg:py-7">
      <PageHeader
        title="PRP & GFC sessions"
        description={description}
        actions={
          <>
            <Button icon={Download} onClick={() => { setExportRange({ from, to }); setExportOpen(true); }}>Export</Button>
            <Button variant="primary" icon={Plus} onClick={openAdd}>Add session</Button>
          </>
        }
      />

      {/* Period + summary: the period drives every figure below it */}
      <div className="flex flex-wrap items-center gap-2 mb-4">
        <Segmented label="Period" value={period} onChange={setPeriod} options={PERIODS} />
        {period === "custom" && (
          <div className="flex items-center gap-1.5">
            <Input type="date" aria-label="From" value={custom.from} max={custom.to} onChange={(e) => setCustom((c) => ({ ...c, from: e.target.value }))} className="w-40 h-8" />
            <span className="text-gray-400 text-sm">to</span>
            <Input type="date" aria-label="To" value={custom.to} min={custom.from} onChange={(e) => setCustom((c) => ({ ...c, to: e.target.value }))} className="w-40 h-8" />
          </div>
        )}
        <Button size="icon-sm" variant="ghost" aria-label="Refresh" title="Refresh" onClick={load} disabled={loading} className="ml-auto">
          <RefreshCw className={`w-4 h-4 ${loading && data ? "animate-spin" : ""}`} aria-hidden />
        </Button>
      </div>

      <section aria-label="Summary" className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-[repeat(3,minmax(0,1fr))_minmax(0,1.6fr)] gap-px bg-gray-200 border border-gray-200 rounded-xl overflow-hidden mb-5">
        {[
          { label: "Sessions", value: summary.total, sub: multiDay ? `${from} → ${to}` : "for the day" },
          { label: "Collected", value: inr(summary.revenue), sub: `${summary.paid} paid` },
          { label: "Awaiting payment", value: summary.unpaid, sub: summary.unpaid ? "sessions unpaid" : "all settled", warn: summary.unpaid > 0 },
        ].map((k, i) => (
          <div key={k.label} className={`bg-white px-4 py-3.5 min-w-0 ${i === 2 ? "col-span-2 sm:col-span-1" : ""}`}>
            <p className="text-[13px] text-gray-500">{k.label}</p>
            {firstLoad ? <Skeleton className="h-7 w-20 mt-1.5" /> : (
              <p className={`mt-1 text-2xl font-semibold tracking-tight tabular-nums ${k.warn ? "text-amber-700" : "text-gray-900"}`}>{k.value}</p>
            )}
            <p className="mt-0.5 text-xs text-gray-500 truncate">{k.sub}</p>
          </div>
        ))}
        <div className="bg-white px-4 py-3.5 col-span-2 sm:col-span-3 lg:col-span-1">
          <p className="text-[13px] text-gray-500">By treatment</p>
          <dl className="mt-2 grid grid-cols-4 gap-2">
            {PROCEDURES.map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setType(type === p ? "all" : p)}
                aria-pressed={type === p}
                className={`press text-left rounded-lg px-2 py-1.5 -mx-1 transition-colors duration-150 ${type === p ? "bg-indigo-50 ring-1 ring-indigo-100" : "hover:bg-gray-50"}`}
              >
                <dt className={`text-xs ${type === p ? "text-indigo-700 font-medium" : "text-gray-500"}`}>{p}</dt>
                <dd className="text-base font-semibold text-gray-900 tabular-nums">{firstLoad ? "–" : typeCount(p)}</dd>
                <dd className="text-[11px] text-gray-500 tabular-nums truncate">{inr(summary.byType?.[p]?.revenue)}</dd>
              </button>
            ))}
          </dl>
        </div>
      </section>

      <section className="bg-white border border-gray-200 rounded-xl">
        {/* Filters: status, treatment, search. Counts come from the period summary. */}
        <div className="flex flex-wrap items-center gap-2 px-4 py-3 border-b border-gray-100">
          <Segmented
            label="Payment status"
            value={status}
            onChange={setStatus}
            options={[
              { id: "all", label: `All ${summary.total}` },
              { id: "paid", label: `Paid ${summary.paid}` },
              { id: "unpaid", label: `Unpaid ${summary.unpaid}` },
            ]}
          />
          <Select aria-label="Treatment" value={type} onChange={(e) => setType(e.target.value)} className="w-auto h-8 text-[13px]">
            <option value="all">All treatments</option>
            {PROCEDURES.map((p) => <option key={p} value={p}>{p} ({typeCount(p)})</option>)}
          </Select>
          <div className="relative flex-1 min-w-48 max-w-xs ml-auto">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400 pointer-events-none" aria-hidden />
            <Input
              type="search"
              aria-label="Search patient"
              placeholder="Search name or phone"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="h-8 pl-8 text-[13px]"
            />
          </div>
          {filtersOn && <Button size="sm" variant="ghost" icon={X} onClick={clearFilters}>Clear</Button>}
        </div>

        {error ? (
          <ErrorState description={error} onRetry={load} />
        ) : firstLoad ? (
          <div className="divide-y divide-gray-100" aria-busy="true" aria-label="Loading sessions">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="flex items-center gap-6 px-4 h-12">
                <Skeleton className="h-3.5 w-40" /><Skeleton className="h-3.5 w-16" /><Skeleton className="h-3.5 w-20" />
                <Skeleton className="h-3.5 w-16 ml-auto" /><Skeleton className="h-5 w-14" />
              </div>
            ))}
          </div>
        ) : rows.length === 0 ? (
          <EmptyState
            title={filtersOn ? "No sessions match these filters" : "No sessions in this period"}
            description={filtersOn ? "Change or clear the filters to see more." : "Sessions appear here once they're scheduled or paid."}
            action={filtersOn ? <Button size="sm" onClick={clearFilters}>Clear filters</Button> : <Button size="sm" variant="primary" icon={Plus} onClick={openAdd}>Add session</Button>}
          />
        ) : (
          <div className={`${table.wrap} transition-opacity duration-150 ${loading ? "opacity-60" : ""}`} aria-busy={loading || undefined}>
            <table className={table.table}>
              <thead className="bg-gray-50/80 border-b border-gray-200">
                <tr>
                  <th className={table.th}>Patient</th>
                  <th className={table.th}>Treatment</th>
                  <th className={table.th}>Branch</th>
                  <th className={table.th}>Date</th>
                  <th className={table.thNum}>Amount</th>
                  <th className={table.th}>Method</th>
                  <th className={table.th}>Status</th>
                  <th className={table.th}><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody className={table.tbody}>
                {rows.map((row, i) => (
                  <tr key={row.transactionId || row.sessionId || `${row.patientId}-${i}`} className="group hover:bg-gray-50/70 transition-colors">
                    <td className="px-4 py-2.5">
                      <p className="font-medium text-gray-900 truncate max-w-56">{row.patientName || "Walk-in"}</p>
                      <p className="text-xs text-gray-500 tabular-nums">{maskPhone(row.patientPhone) || "—"}</p>
                    </td>
                    <td className={table.td}>
                      {row.procedure || "PRP"}
                      {row.sessionNumber ? <span className="text-gray-400"> · #{row.sessionNumber}</span> : null}
                    </td>
                    <td className={table.td}>{row.branch || "—"}</td>
                    <td className={`${table.td} text-gray-500`}>{fmtWhen(row.date)}</td>
                    <td className={table.tdNum}>{row.status === "paid" ? inr(row.amount) : <span className="text-gray-400">—</span>}</td>
                    <td className={`${table.td} text-gray-500`}>{row.method ? methodLabel(row.method) : "—"}</td>
                    <td className={table.td}>
                      {row.status === "paid"
                        ? <Badge tone="green"><CheckCircle2 className="w-3 h-3" aria-hidden />Paid</Badge>
                        : <Badge tone="amber"><Clock className="w-3 h-3" aria-hidden />Unpaid</Badge>}
                    </td>
                    <td className="px-4 py-2 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        {row.status === "unpaid" && row.patientId && (
                          <Button size="sm" onClick={() => { setPayTarget(row); setPayForm(EMPTY_PAY); setPayError(""); }}>Mark paid</Button>
                        )}
                        {/* Paid rows delete their transaction; unpaid ones only the scheduled session. */}
                        {canDelete && (row.status !== "paid" || !canWriteTransaction(session?.user, "delete", row)) && (
                          <Button size="icon-sm" variant="danger-ghost" aria-label={`Delete session for ${row.patientName || "walk-in"}`} title="Delete session" onClick={() => setDelTarget(row)}>
                            <Trash2 className="w-4 h-4" aria-hidden />
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {!error && data && data.total > 0 && (
          <Pagination
            page={page}
            pageSize={pageSize}
            total={data.total}
            onPage={setPage}
            onPageSize={setPageSize}
            loading={loading}
          />
        )}
      </section>

      {/* ── Add session ── */}
      {addOpen && (
        <Modal
          title="Add session"
          description="Records a treatment session and, if paid now, its payment."
          size="md"
          busy={saving}
          onClose={() => setAddOpen(false)}
          footer={
            <>
              <Button onClick={() => setAddOpen(false)} disabled={saving}>Cancel</Button>
              <Button variant="primary" loading={saving} onClick={handleAdd}>Save {addForm.procedure} session</Button>
            </>
          }
        >
          <div className="space-y-5">
            <section className="space-y-3" aria-label="Treatment">
              <h3 className="text-[13px] font-semibold text-gray-900">Treatment</h3>
              <Segmented label="Treatment" value={addForm.procedure} onChange={(v) => setA({ procedure: v })} options={PROCEDURES.map((p) => ({ id: p, label: p }))} />
              <div className="grid grid-cols-2 gap-3">
                <Field label="Session date" htmlFor="prp-date" required error={addErrors.date}>
                  <Input id="prp-date" type="date" value={addForm.date} onChange={(e) => setA({ date: e.target.value })} invalid={!!addErrors.date} />
                </Field>
                <Field label="Session number" htmlFor="prp-num" hint="Blank = next number">
                  <Input id="prp-num" type="number" min={1} placeholder="Auto" value={addForm.sessionNumber} onChange={(e) => setA({ sessionNumber: e.target.value })} />
                </Field>
              </div>
            </section>

            <section className="space-y-3 pt-4 border-t border-gray-100" aria-label="Patient">
              <h3 className="text-[13px] font-semibold text-gray-900">Patient</h3>
              {addForm.patientId ? (
                <div className="flex items-center gap-3 h-12 px-3 rounded-lg border border-indigo-200 bg-indigo-50">
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-gray-900 truncate">{addForm.patientName}</p>
                    <p className="text-xs text-gray-500 tabular-nums">{maskPhone(addForm.patientPhone)}</p>
                  </div>
                  <Button size="sm" variant="ghost" onClick={() => setA({ patientId: "", patientName: "", patientPhone: "", patientSearch: "" })}>Change</Button>
                </div>
              ) : (
                <>
                  <Field label="Find patient" htmlFor="prp-patient" error={addErrors.patient}>
                    <div className="relative">
                      <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400 pointer-events-none" aria-hidden />
                      <Input
                        id="prp-patient"
                        autoComplete="off"
                        placeholder="Name or phone"
                        value={addForm.patientSearch}
                        onChange={(e) => setA({ patientSearch: e.target.value })}
                        className="pl-8"
                        invalid={!!addErrors.patient}
                        role="combobox"
                        aria-expanded={patientResults.length > 0}
                        aria-controls="prp-patient-list"
                      />
                      {searching && <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-gray-400">Searching…</span>}
                      {patientResults.length > 0 && (
                        <ul id="prp-patient-list" role="listbox" className="pop-in absolute z-10 left-0 right-0 mt-1 max-h-60 overflow-y-auto rounded-lg border border-gray-200 bg-white shadow-lg p-1">
                          {patientResults.map((p) => (
                            <li key={p._id} role="option" aria-selected="false">
                              <button
                                type="button"
                                onClick={() => { setA({ patientId: p._id, patientName: p.personal?.name || "", patientPhone: p.personal?.phone || "", patientSearch: p.personal?.name || "" }); setPatientResults([]); }}
                                className="w-full flex items-center justify-between gap-3 px-2.5 py-2 rounded-md text-left hover:bg-indigo-50"
                              >
                                <span className="text-sm text-gray-900 truncate">{p.personal?.name}</span>
                                <span className="text-xs text-gray-500 tabular-nums shrink-0">{maskPhone(p.personal?.phone)} · {p.personal?.branch}</span>
                              </button>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </Field>
                  {patientQ.length >= 2 && !searching && patientResults.length === 0 && (
                    <div className="rounded-lg border border-dashed border-gray-300 bg-gray-50/60 p-3 space-y-3">
                      <p className="text-xs text-gray-600">No patient found. Record it as a walk-in:</p>
                      <div className="grid grid-cols-2 gap-3">
                        <Field label="Name" htmlFor="prp-wname">
                          <Input id="prp-wname" value={addForm.patientName} onChange={(e) => setA({ patientName: e.target.value })} />
                        </Field>
                        <Field label="Phone" htmlFor="prp-wphone" error={addErrors.phone}>
                          <Input id="prp-wphone" type="tel" value={addForm.patientPhone} onChange={(e) => setA({ patientPhone: e.target.value })} invalid={!!addErrors.phone} />
                        </Field>
                      </div>
                    </div>
                  )}
                </>
              )}
            </section>

            <section className="space-y-3 pt-4 border-t border-gray-100" aria-label="Payment">
              <h3 className="text-[13px] font-semibold text-gray-900">Payment</h3>
              <Segmented
                label="Payment"
                value={addForm.isPaid ? "paid" : "unpaid"}
                onChange={(v) => setA({ isPaid: v === "paid" })}
                options={[{ id: "paid", label: "Paid now" }, { id: "unpaid", label: "Not paid yet" }]}
              />
              {addForm.isPaid && (
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Amount (₹)" htmlFor="prp-amt" required error={addErrors.amount}>
                    <Input id="prp-amt" type="number" min="0" inputMode="decimal" value={addForm.amount} onChange={(e) => setA({ amount: e.target.value })} invalid={!!addErrors.amount} />
                  </Field>
                  <Field label="Discount (₹)" htmlFor="prp-disc">
                    <Input id="prp-disc" type="number" min="0" inputMode="decimal" value={addForm.discount} onChange={(e) => setA({ discount: e.target.value })} />
                  </Field>
                  <Field label="Method" htmlFor="prp-method" required>
                    <Select id="prp-method" value={addForm.method} onChange={(e) => setA({ method: e.target.value })}>
                      {METHODS.map((m) => <option key={m} value={m}>{methodLabel(m)}</option>)}
                    </Select>
                  </Field>
                  {["upi", "card", "banking"].includes(addForm.method) && (
                    <Field label={addForm.method === "upi" ? "UPI / transaction ID" : "Reference ID"} htmlFor="prp-ref">
                      <Input id="prp-ref" value={addForm.paymentId} onChange={(e) => setA({ paymentId: e.target.value })} />
                    </Field>
                  )}
                </div>
              )}
              <Field label="Remarks" htmlFor="prp-rem">
                <Textarea id="prp-rem" rows={2} value={addForm.remarks} onChange={(e) => setA({ remarks: e.target.value })} className="h-16 min-h-0 resize-none" />
              </Field>
            </section>
          </div>
        </Modal>
      )}

      {/* ── Mark paid ── */}
      {payTarget && (
        <Modal
          title={`Record ${payTarget.procedure || "PRP"} payment`}
          description={`${payTarget.patientName || "Walk-in"}${payTarget.sessionNumber ? ` · session #${payTarget.sessionNumber}` : ""}`}
          size="sm"
          busy={paying}
          onClose={() => setPayTarget(null)}
          footer={
            <>
              <Button onClick={() => setPayTarget(null)} disabled={paying}>Cancel</Button>
              <Button variant="primary" loading={paying} onClick={handleMarkPaid}>Record payment</Button>
            </>
          }
        >
          <div className="grid grid-cols-2 gap-3">
            <Field label="Amount (₹)" htmlFor="pay-amt" required error={payError}>
              <Input id="pay-amt" type="number" min="0" inputMode="decimal" autoFocus value={payForm.amount} onChange={(e) => { setPayForm((f) => ({ ...f, amount: e.target.value })); setPayError(""); }} invalid={!!payError} />
            </Field>
            <Field label="Discount (₹)" htmlFor="pay-disc">
              <Input id="pay-disc" type="number" min="0" inputMode="decimal" value={payForm.discount} onChange={(e) => setPayForm((f) => ({ ...f, discount: e.target.value }))} />
            </Field>
            <Field label="Method" htmlFor="pay-method" required className={["upi", "card", "banking"].includes(payForm.method) ? "" : "col-span-2"}>
              <Select id="pay-method" value={payForm.method} onChange={(e) => setPayForm((f) => ({ ...f, method: e.target.value }))}>
                {METHODS.map((m) => <option key={m} value={m}>{methodLabel(m)}</option>)}
              </Select>
            </Field>
            {["upi", "card", "banking"].includes(payForm.method) && (
              <Field label="Reference ID" htmlFor="pay-ref">
                <Input id="pay-ref" value={payForm.paymentId} onChange={(e) => setPayForm((f) => ({ ...f, paymentId: e.target.value }))} />
              </Field>
            )}
            <Field label="Remarks" htmlFor="pay-rem" className="col-span-2">
              <Input id="pay-rem" value={payForm.remarks} onChange={(e) => setPayForm((f) => ({ ...f, remarks: e.target.value }))} />
            </Field>
          </div>
        </Modal>
      )}

      {/* ── Delete ── */}
      {delTarget && (
        <ConfirmDialog
          title="Delete this session?"
          message={
            delTarget.status === "paid"
              ? `The ${delTarget.procedure || "PRP"} session for ${delTarget.patientName || "this walk-in"} and its ${inr(delTarget.amount)} payment will be deleted. This can't be undone.`
              : `The ${delTarget.procedure || "PRP"} session for ${delTarget.patientName || "this patient"} will be deleted. This can't be undone.`
          }
          confirmLabel="Delete session"
          busy={deleting}
          onConfirm={handleDelete}
          onClose={() => setDelTarget(null)}
        />
      )}

      {/* ── Export ── */}
      {exportOpen && (
        <Modal
          title="Export sessions"
          description="Paid and unpaid sessions in the range, as an Excel file."
          size="sm"
          busy={exporting}
          onClose={() => setExportOpen(false)}
          footer={
            <>
              <Button onClick={() => setExportOpen(false)} disabled={exporting}>Cancel</Button>
              <Button variant="primary" icon={Download} loading={exporting} disabled={!exportRange.from || !exportRange.to} onClick={handleExport}>Download</Button>
            </>
          }
        >
          <div className="grid grid-cols-2 gap-3">
            <Field label="From" htmlFor="exp-from">
              <Input id="exp-from" type="date" value={exportRange.from} max={exportRange.to} onChange={(e) => setExportRange((r) => ({ ...r, from: e.target.value }))} />
            </Field>
            <Field label="To" htmlFor="exp-to">
              <Input id="exp-to" type="date" value={exportRange.to} min={exportRange.from} onChange={(e) => setExportRange((r) => ({ ...r, to: e.target.value }))} />
            </Field>
          </div>
        </Modal>
      )}
    </main>
  );
}
