"use client";

import { useState } from "react";
import Link from "next/link";
import { RefreshCw, X } from "lucide-react";
import { DEPARTMENT_LABEL, SEVERITY, alertAction, alertRequest, figure, timeAgo } from "@/components/owner/alerts/alertUi";
import OwnerPage from "@/components/owner/OwnerPage";
import OwnerTable from "@/components/owner/OwnerTable";
import OwnerTabs from "@/components/owner/OwnerTabs";
import { useToast } from "@/components/Toast";
import { Button, ConfirmDialog, ErrorState, Input, Select, Skeleton, Textarea, buttonClass } from "@/components/ui";
import { formatDateTime } from "@/lib/owner/format";
import useCrmData from "@/lib/useCrmData";

// Open = critical + warning (what the bell counts); Info = open info alerts, shown only here.
const TABS = [{ value: "open", label: "Open" }, { value: "info", label: "Info" }, { value: "snoozed", label: "Snoozed" }, { value: "resolved", label: "Resolved" }];
const BOOKS = { RYAN: "Ryan", LADOLCE: "La Dolce", SHARED: "Both" };
const Pill = ({ s }) => <span className={`inline-flex h-5 items-center rounded-full px-2 text-xs font-medium ${SEVERITY[s].pill}`}>{SEVERITY[s].label}</span>;

const COLUMNS = [
  { key: "severity", label: "Severity", render: (a) => <Pill s={a.severity} /> },
  { key: "title", label: "Alert", render: (a) => <span className="font-medium text-gray-900 whitespace-normal">{a.title}</span> },
  { key: "department", label: "Department", render: (a) => DEPARTMENT_LABEL[a.department] || a.department },
  { key: "figure", label: "Count · amount", render: (a) => <span className="tabular-nums">{figure(a) || "—"}</span> },
  { key: "entity", label: "Books", render: (a) => BOOKS[a.entity] || a.entity, hidden: true },
  { key: "lastSeenAt", label: "Last seen", render: (a) => timeAgo(a.lastSeenAt) },
  { key: "firstSeenAt", label: "First seen", render: (a) => timeAgo(a.firstSeenAt), hidden: true },
];

function AlertDrawer({ id, onClose }) {
  const toast = useToast();
  const { data, error, mutate } = useCrmData(`/api/owner/alerts/${id}`, { keepPreviousData: false });
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const a = data?.data;
  const act = async (body, done) => {
    setBusy(true);
    try { await alertAction(id, { ...body, note }); await mutate(); setNote(""); toast.success(done); }
    catch (e) { toast.error(e.message); }
    finally { setBusy(false); }
  };

  return (
    <aside role="dialog" aria-label="Alert" className="drawer-in fixed inset-0 z-[55] flex flex-col bg-white sm:inset-y-0 sm:left-auto sm:right-0 sm:w-[440px] sm:border-l sm:border-gray-200 sm:shadow-xl">
      <header className="flex items-start gap-2 border-b border-gray-200 px-4 py-3">
        <div className="min-w-0 flex-1">
          {a && <div className="flex items-center gap-2"><Pill s={a.severity} /><span className="text-xs text-gray-500">{DEPARTMENT_LABEL[a.department]} · {a.status}</span></div>}
          <h2 className="mt-1 text-[15px] font-semibold text-gray-900">{a?.title || "Alert"}</h2>
        </div>
        <button type="button" onClick={onClose} className={buttonClass("ghost", "icon-sm")} aria-label="Close"><X className="h-4 w-4" aria-hidden /></button>
      </header>
      <div className="flex-1 space-y-5 overflow-y-auto p-4 text-sm">
        {error ? <ErrorState description={error.message} onRetry={() => mutate()} /> : !a ? <Skeleton className="h-40" /> : (
          <>
            {a.detail && <p className="text-gray-700">{a.detail}</p>}
            {a.booksCount && <p className="text-xs text-gray-500">Books: {Object.entries(a.booksCount).map(([b, n]) => `${BOOKS[b] || b} ${n}`).join(" · ")} (the list shows the books selected at the top)</p>}
            {a.rule && <p className="text-xs text-gray-500"><span className="font-medium text-gray-700">{a.rule.title}:</span> {a.rule.description}</p>}
            {a.href && <Link href={a.href} className="inline-block font-medium text-indigo-700 hover:underline">Open the list →</Link>}
            {a.items.length > 0 && (
              <section>
                <h3 className="mb-1.5 text-xs font-medium text-gray-500">{a.count > a.items.length ? `First ${a.items.length} of ${a.count.toLocaleString("en-IN")}` : `${a.items.length} ${a.items.length === 1 ? "record" : "records"}`}</h3>
                <ul className="divide-y divide-gray-100 rounded-md border border-gray-200">
                  {a.items.map((it, i) => (
                    <li key={`${it.id}-${i}`} className="px-3 py-2">
                      {it.href ? <Link href={it.href} className="font-medium text-gray-900 hover:underline">{it.label}</Link> : <span className="font-medium text-gray-900">{it.label}</span>}
                      {it.sub && <span className="block text-xs text-gray-500">{it.sub}</span>}
                    </li>
                  ))}
                </ul>
              </section>
            )}
            <section>
              <h3 className="mb-1.5 text-xs font-medium text-gray-500">History</h3>
              <dl className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-[13px]">
                <dt className="text-gray-500">First seen</dt><dd>{formatDateTime(a.firstSeenAt)}</dd>
                <dt className="text-gray-500">Last seen</dt><dd>{formatDateTime(a.lastSeenAt)}</dd>
                {a.snoozedUntil && a.status === "snoozed" && <><dt className="text-gray-500">Snoozed until</dt><dd>{formatDateTime(a.snoozedUntil)}</dd></>}
                {a.resolvedAt && <><dt className="text-gray-500">Resolved</dt><dd>{formatDateTime(a.resolvedAt)} {a.autoResolved ? "(cleared by itself)" : a.resolvedBy ? `by ${a.resolvedBy.name}` : ""}</dd></>}
                {a.note && <><dt className="text-gray-500">Note</dt><dd>{a.note}</dd></>}
              </dl>
            </section>
          </>
        )}
      </div>
      {a && (
        <footer className="space-y-2 border-t border-gray-200 p-3">
          <label htmlFor="alert-note" className="sr-only">Note</label>
          <Textarea id="alert-note" rows={2} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Note (optional)" />
          <div className="flex flex-wrap gap-2">
            {a.status !== "resolved" && <Button variant="primary" size="sm" disabled={busy} onClick={() => act({ action: "resolve" }, "Marked resolved")}>Resolve</Button>}
            {a.status !== "resolved" && [1, 3, 7].map((d) => <Button key={d} size="sm" disabled={busy} onClick={() => act({ action: "snooze", days: d }, `Snoozed for ${d} ${d === 1 ? "day" : "days"}`)}>Snooze {d}d</Button>)}
            {a.status !== "open" && <Button size="sm" disabled={busy} onClick={() => act({ action: "reopen" }, "Reopened")}>Reopen</Button>}
          </div>
        </footer>
      )}
    </aside>
  );
}

function Refresh() {
  const toast = useToast();
  const { data } = useCrmData("/api/owner/alerts/summary");
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const s = data?.data;
  const startFresh = async () => {
    setBusy(true);
    try {
      const r = await alertRequest("/api/owner/alerts/baseline", null, "POST");
      toast.success(`Marked ${r.acksWritten.toLocaleString("en-IN")} items as seen; ${r.openAfter} open alerts`);
      setConfirm(false);
    } catch (e) { toast.error(e.message); }
    finally { setBusy(false); }
  };
  const run = async () => {
    setBusy(true);
    try {
      const r = await alertRequest("/api/owner/alerts/run", null, "POST");
      if (r.skipped) toast.success("A check is already running; refresh in a minute.");
      else toast.success(`Checked ${r.rules.length} rules${r.rules.some((x) => !x.ok) ? `, ${r.rules.filter((x) => !x.ok).length} failed` : ""}`);
    } catch (e) { toast.error(e.message); }
    finally { setBusy(false); }
  };
  return (
    <div className="flex items-center gap-2">
      <span className="hidden text-xs text-gray-500 sm:inline">
        {s?.baselineAt && <>Alerts counting from {formatDateTime(s.baselineAt)} · </>}
        {s?.lastRunAt ? `Checked ${timeAgo(s.lastRunAt)}` : "Not checked yet"}{s?.failedRules?.length ? ` · ${s.failedRules.length} rules failed` : ""}
      </span>
      <Button size="sm" disabled={busy} onClick={() => setConfirm(true)}>Start fresh</Button>
      <Button size="sm" loading={busy} icon={RefreshCw} onClick={run}>Refresh alerts</Button>
      {confirm && <ConfirmDialog title="Start fresh?" message="Mark all current alerts as seen? Only new problems will alert from now on." confirmLabel="Start fresh" tone="primary" busy={busy} onConfirm={startFresh} onClose={() => setConfirm(false)} />}
    </div>
  );
}

export default function AlertsPage() {
  return (
    <OwnerPage title="Alerts" description="Everything that needs attention: patients stuck, money leaking, data not entered, people falling behind." filterBar={false} actions={<Refresh />}>
      {({ filters, setFilters, params }) => {
        const tab = TABS.some((t) => t.value === params.get("status")) ? params.get("status") : "open";
        const status = tab === "info" ? "open" : tab;
        const severity = tab === "info" ? "info" : params.get("severity") || (tab === "open" ? "attention" : "");
        const extra = { status, department: params.get("department") || "", severity, q: params.get("q") || "" };
        const open = params.get("id");
        return (
          <>
            <OwnerTabs label="Status" tabs={TABS} value={tab} onChange={(v) => setFilters({ status: v === "open" ? "" : v, severity: "" })} className="mb-4" />
            <OwnerTable id="owner-alerts" path="/api/owner/alerts/list" filters={filters} extra={extra} columns={COLUMNS} onRow={(a) => setFilters({ id: a.id })}
              download={{ dataset: "alerts.list" }} emptyTitle={tab === "open" ? "Nothing needs attention" : tab === "info" ? "No info alerts" : `No ${status} alerts`}
              controls={<>
                <Select aria-label="Department" value={extra.department} onChange={(e) => setFilters({ department: e.target.value })} className="md:w-44">
                  <option value="">All departments</option>
                  {Object.entries(DEPARTMENT_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </Select>
                <Select aria-label="Severity" value={extra.severity === "attention" ? "" : extra.severity} disabled={tab === "info"} onChange={(e) => setFilters({ severity: e.target.value })} className="md:w-36">
                  <option value="">{tab === "open" ? "Critical + warning" : "Any severity"}</option>
                  {Object.entries(SEVERITY).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
                </Select>
                <Input type="search" aria-label="Search alerts" placeholder="Search alerts or names" defaultValue={extra.q} className="col-span-2 md:w-64"
                  onKeyDown={(e) => e.key === "Enter" && setFilters({ q: e.currentTarget.value.trim() })} />
              </>} />
            {open && <AlertDrawer id={open} onClose={() => setFilters({ id: "" })} />}
          </>
        );
      }}
    </OwnerPage>
  );
}
