"use client";

import { use } from "react";
import { Sparkles } from "lucide-react";
import { useOpenAssistant, useRegisterRecord } from "@/components/owner/OwnerNav";
import KpiCard, { KpiGrid } from "@/components/owner/KpiCard";
import Updated from "@/components/owner/Updated";
import RecordAlerts from "@/components/owner/alerts/RecordAlerts";
import useOwnerData from "@/components/owner/useOwnerData";
import { AdminLink, BackLink, DocStatus, Documents, HistoryTable, LogList, Ref, adminReceivableHref, patientHref } from "@/components/owner/finance/financeUi";
import { Facts } from "@/components/owner/marketing/marketingUi";
import { EmptyState, ErrorState, Page, Panel, Skeleton, buttonClass } from "@/components/ui";
import { formatDate, formatDays, formatMoney } from "@/lib/owner/format";

const label = (v) => String(v || "").replace(/_/g, " ").toLowerCase().replace(/^./, (c) => c.toUpperCase());

// Raised → due → each receipt → today, in date order.
function Timeline({ r }) {
  const items = [
    { at: r.createdAt, text: `Raised for ${formatMoney(r.raised)}` },
    ...(r.dueDate ? [{ at: r.dueDate, text: "Due" }] : []),
    ...r.history.map((h) => ({ at: h.date, text: `${h.kind}: ${formatMoney(h.amount)}` })),
  ].sort((a, b) => new Date(a.at) - new Date(b.at));
  return (
    <ol className="space-y-3 text-sm">
      {items.map((i, n) => <li key={n} className="border-l-2 border-gray-200 pl-3"><p className="text-gray-900">{i.text}</p><p className="text-xs text-gray-500">{formatDate(i.at)}</p></li>)}
      <li className="border-l-2 border-gray-900 pl-3"><p className="text-gray-900">Today: {formatMoney(r.pending)} pending{r.daysOverdue > 0 ? `, ${formatDays(r.daysOverdue)} past due` : ""}</p></li>
    </ol>
  );
}

export default function ReceivablePage({ params }) {
  const { id } = use(params);
  const { data: r, meta, error, isLoading, refreshing, refresh } = useOwnerData(`/api/owner/finance/receivables/${id}`);
  const openAssistant = useOpenAssistant();
  useRegisterRecord(r && { type: "receivable", id, label: r.payer || "Receivable" });
  const back = <BackLink href="/owner/finance/receivables">Receivables</BackLink>;
  if (error) return <Page>{back}{error.status === 404 ? <EmptyState title="Receivable not found" description="It doesn't exist, was deleted, or belongs to the other books." /> : <ErrorState description={error.message} onRetry={refresh} />}</Page>;
  if (isLoading) return <Page>{back}<Skeleton className="mb-4 h-24" /><Skeleton className="h-96" /></Page>;
  return (
    <Page>
      {back}
      <header className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2"><h1 className="text-xl font-semibold tracking-tight text-gray-900">{r.payer || "Receivable"}</h1><DocStatus status={r.status} /></div>
          <p className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-sm text-gray-600"><span>{label(r.purpose)}</span>{r.category && <span>{r.category}{r.subType ? ` · ${r.subType}` : ""}</span>}<span>{r.branch}</span><span>Raised {formatDate(r.createdAt)}</span></p>
        </div>
        <div className="flex flex-col items-end gap-2"><Updated meta={meta} onRefresh={refresh} busy={refreshing} /><AdminLink href={adminReceivableHref(id)} /></div>
      </header>
      <KpiGrid className="mb-4">
        <KpiCard label="Raised" format="money" value={r.raised} />
        <KpiCard label="Received" format="money" value={r.received} />
        <KpiCard label="Pending" format="money" value={r.pending} />
        <KpiCard label="Days past due" format="count" value={r.daysOverdue > 0 ? r.daysOverdue : 0} note={r.dueDate ? `Due ${formatDate(r.dueDate)}` : "No due date"} />
      </KpiGrid>
      <div className="grid items-start gap-4 lg:grid-cols-3">
        <div className="min-w-0 space-y-4 lg:col-span-2">
          <Panel flush title="Receipts" description="Payments, allocations, advances and borrowings against it"><HistoryTable rows={r.history} empty="Nothing received yet" /></Panel>
          <Panel title="Ageing"><Timeline r={r} /></Panel>
          <Panel title="History"><LogList items={r.log} /></Panel>
          {r.documents.length > 0 && <Panel title="Documents"><Documents items={r.documents} /></Panel>}
        </div>
        <aside className="space-y-4">
          <RecordAlerts id={id} />
          <button type="button" onClick={openAssistant} className={buttonClass("secondary", undefined, "w-full justify-center")}><Sparkles className="h-4 w-4" aria-hidden />Ask AI about this receivable</button>
          <Panel title="Details">
            <Facts items={[
              ["Patient", r.patient ? <Ref key="p" href={patientHref(r.patient.id)}>{r.patient.name || "Patient"}</Ref> : ""], ["Phone", r.patient?.phone], ["Payer kind", label(r.payerKind)], ["Period", r.period],
              ["Collab case", r.collabCaseId], ["Raised by", r.createdBy], ["Already in the P&L", r.costAlreadyRecognised ? "Yes" : ""], ["Left out of the P&L", r.excludeFromPnl ? "Yes" : ""], ["Remarks", r.remarks],
            ]} />
          </Panel>
        </aside>
      </div>
    </Page>
  );
}
