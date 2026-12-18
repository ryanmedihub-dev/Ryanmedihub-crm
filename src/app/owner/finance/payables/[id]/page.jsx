"use client";

import { use } from "react";
import { Sparkles } from "lucide-react";
import { useOpenAssistant, useRegisterRecord } from "@/components/owner/OwnerNav";
import KpiCard, { KpiGrid } from "@/components/owner/KpiCard";
import Updated from "@/components/owner/Updated";
import RecordAlerts from "@/components/owner/alerts/RecordAlerts";
import useOwnerData from "@/components/owner/useOwnerData";
import { AdminLink, BackLink, DocStatus, Documents, HistoryTable, LogList, Ref, adminPayableHref, patientHref, payableHref, txnHref } from "@/components/owner/finance/financeUi";
import { Facts } from "@/components/owner/marketing/marketingUi";
import { Badge, EmptyState, ErrorState, Page, Panel, Skeleton, buttonClass } from "@/components/ui";
import { formatDate, formatDateTime, formatMoney } from "@/lib/owner/format";

const label = (v) => String(v || "").replace(/_/g, " ").toLowerCase().replace(/^./, (c) => c.toUpperCase());
const money = (v) => (v ? formatMoney(v) : "");

export default function PayablePage({ params }) {
  const { id } = use(params);
  const { data: p, meta, error, isLoading, refreshing, refresh } = useOwnerData(`/api/owner/finance/payables/${id}`);
  const openAssistant = useOpenAssistant();
  useRegisterRecord(p && { type: "payable", id, label: p.payee || "Payable" });
  const back = <BackLink href="/owner/finance/payables">Payables</BackLink>;
  if (error) return <Page>{back}{error.status === 404 ? <EmptyState title="Payable not found" description="It doesn't exist, was deleted, or belongs to the other books." /> : <ErrorState description={error.message} onRetry={refresh} />}</Page>;
  if (isLoading) return <Page>{back}<Skeleton className="mb-4 h-24" /><Skeleton className="h-96" /></Page>;
  const tds = p.tax.tds, gst = p.tax.gst;
  return (
    <Page>
      {back}
      <header className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2"><h1 className="text-xl font-semibold tracking-tight text-gray-900">{p.payee || "Payable"}</h1><DocStatus status={p.status} />{p.costAlreadyRecognised && <Badge tone="blue">Cost already in the P&amp;L</Badge>}</div>
          <p className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-sm text-gray-600"><span>{label(p.purpose)}</span>{p.category && <span>{p.category}{p.subType ? ` · ${p.subType}` : ""}</span>}{p.period && <span>For {p.period}</span>}<span>{p.branch}</span><span>Raised {formatDate(p.createdAt)}</span></p>
        </div>
        <div className="flex flex-col items-end gap-2"><Updated meta={meta} onRefresh={refresh} busy={refreshing} /><AdminLink href={adminPayableHref(p)} /></div>
      </header>
      {p.cancellation && <p className="mb-4 rounded-lg bg-gray-100 px-3 py-2 text-[13px] text-gray-700">Cancelled{p.cancellation.by ? ` by ${p.cancellation.by}` : ""}{p.cancellation.at ? ` on ${formatDateTime(p.cancellation.at)}` : ""}{p.cancellation.note ? `: ${p.cancellation.note}` : ""}.</p>}
      <KpiGrid className="mb-4">
        <KpiCard label="Raised" format="money" value={p.raised} />
        <KpiCard label="Paid" format="money" value={p.paid} note={p.advanceInHand > 0 ? `${formatMoney(p.advanceInHand)} paid over` : undefined} />
        <KpiCard label="Pending" format="money" goodWhen="down" value={p.pending} />
        <KpiCard label="Days past due" format="count" value={p.daysOverdue > 0 ? p.daysOverdue : 0} note={p.dueDate ? `Due ${formatDate(p.dueDate)}` : "No due date"} />
      </KpiGrid>
      <div className="grid items-start gap-4 lg:grid-cols-3">
        <div className="min-w-0 space-y-4 lg:col-span-2">
          <Panel flush title="Payments" description="Payments, loan repayments and advances settled against it; struck-through rows don't count (not approved or cancelled)"><HistoryTable rows={p.history} /></Panel>
          {(tds || gst) && (
            <Panel title="Tax">
              <Facts items={[
                ["TDS", tds ? (tds.role === "TDS" ? "This is the TDS part of a bill" : `${tds.rate ?? ""}% held back`) : ""], ["Gross bill", tds ? money(tds.gross) : ""],
                [tds?.role === "TDS" ? "Main bill" : "TDS part", tds?.linked ? <Ref key="l" href={payableHref(tds.linked.id)}>{`${tds.linked.label || "Payable"} · ${formatMoney(tds.linked.amount)}${tds.linked.cancelled ? " (cancelled)" : ""}`}</Ref> : ""],
                ["Base amount", gst ? money(gst.baseAmount) : ""], ["GST", gst?.gstAmount ? `${money(gst.gstAmount)} at ${gst.gstRate}%` : ""], ["Invoice total", gst ? money(gst.invoiceTotal) : ""],
                ["From entry", gst ? <Ref key="t" href={txnHref(gst.transactionId)}>Open</Ref> : ""],
              ]} />
            </Panel>
          )}
          <Panel title="History"><LogList items={p.log} /></Panel>
          {p.documents.length > 0 && <Panel title="Documents"><Documents items={p.documents} /></Panel>}
        </div>
        <aside className="space-y-4">
          <RecordAlerts id={id} />
          <button type="button" onClick={openAssistant} className={buttonClass("secondary", undefined, "w-full justify-center")}><Sparkles className="h-4 w-4" aria-hidden />Ask AI about this payable</button>
          <Panel title="Details">
            <Facts items={[
              ["Payee kind", label(p.payeeKind)], ["Patient", p.patient ? <Ref key="p" href={patientHref(p.patient.id)}>{p.patient.name || "Patient"}</Ref> : ""],
              ["Raised from", p.sourceTransactionId ? <Ref key="s" href={txnHref(p.sourceTransactionId)}>An entry</Ref> : ""], ["Raised by", p.createdBy],
              ["Cost already recognised", p.costAlreadyRecognised ? "Yes" : "No"], ["Left out of the P&L", p.excludeFromPnl ? "Yes" : ""],
              ["Net pending", p.netPending < 0 ? `${formatMoney(-p.netPending)} paid in advance` : ""], ["Remarks", p.remarks],
            ]} />
          </Panel>
        </aside>
      </div>
    </Page>
  );
}
