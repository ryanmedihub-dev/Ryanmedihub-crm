"use client";

import { use, useState } from "react";
import { Lock, Sparkles } from "lucide-react";
import { useOpenAssistant, useRegisterRecord } from "@/components/owner/OwnerNav";
import OwnerTabs from "@/components/owner/OwnerTabs";
import Updated from "@/components/owner/Updated";
import RecordAlerts from "@/components/owner/alerts/RecordAlerts";
import useOwnerData from "@/components/owner/useOwnerData";
import { AdminLink, BackLink, DocStatus, Documents, LoanBadge, Ref, accountHref, adminTxnHref, patientHref, payableHref, receivableHref, txnHref, vendorHref } from "@/components/owner/finance/financeUi";
import { Facts } from "@/components/owner/marketing/marketingUi";
import { MiniTable } from "@/components/owner/sales/salesUi";
import { Badge, EmptyState, ErrorState, Page, Panel, Skeleton, buttonClass } from "@/components/ui";
import { formatDate, formatDateTime, formatMoney } from "@/lib/owner/format";

const money = (v) => (v ? formatMoney(v) : "");
const yes = (v) => (v ? "Yes" : "");

function Settlement({ s }) {
  const rows = [
    ...s.payables.map((d) => ({ ...d, href: payableHref(d.id), what: "Payable" })),
    ...s.receivables.map((d) => ({ ...d, href: receivableHref(d.id), what: "Receivable" })),
    ...s.advances.map((a) => ({ ...a, label: a.party, what: a.direction === "IN" ? "Advance recovered" : "Advance settled" })),
  ];
  return (
    <MiniTable rows={rows} empty="Not linked to a payable, receivable or advance" columns={[
      { key: "what", label: "Linked", render: (r) => <Ref href={r.href}>{r.what}</Ref> }, { key: "label", label: "Party" }, { key: "head", label: "For" },
      { key: "amount", label: "Document amount", format: "money" }, { key: "allocated", label: "This entry", format: "money" }, { key: "cancelled", label: "", render: (r) => (r.cancelled ? <Badge>Cancelled</Badge> : "") },
    ]} />
  );
}

function History({ d }) {
  return (
    <ol className="space-y-3 text-sm">
      <li className="border-l-2 border-gray-200 pl-3"><p className="text-gray-900">Entered by {d.enteredBy.name || "unknown"}{d.enteredBy.branch ? ` (${d.enteredBy.branch})` : ""}</p><p className="text-xs text-gray-500">{formatDateTime(d.enteredBy.at)}</p></li>
      {d.approval.by && <li className="border-l-2 border-gray-200 pl-3"><p className="text-gray-900"><DocStatus status={d.approval.status} /> by {d.approval.by}</p><p className="text-xs text-gray-500">{formatDateTime(d.approval.at)}</p></li>}
      {[...d.editors].reverse().map((e, i) => (
        <li key={i} className="border-l-2 border-gray-200 pl-3">
          <p className="text-gray-900">Edited by {e.name || "unknown"}{e.branch ? ` (${e.branch})` : ""}</p>
          <p className="text-xs text-gray-500">{formatDateTime(e.at)}</p>
          {e.fields.length > 0 && <ul className="mt-1 space-y-0.5 text-[13px] text-gray-700">{e.fields.map((f, j) => <li key={j}><span className="text-gray-500">{f.name}:</span> {f.from || "—"} → {f.to || "—"}</li>)}</ul>}
        </li>
      ))}
    </ol>
  );
}

export default function TransactionPage({ params }) {
  const { id } = use(params);
  const [tab, setTab] = useState("");
  const { data: d, meta, error, isLoading, refreshing, refresh } = useOwnerData(`/api/owner/finance/transactions/${id}`);
  const openAssistant = useOpenAssistant();
  const r = d?.row;
  useRegisterRecord(r && { type: "transaction", id, label: `${formatMoney(r.amount)} · ${new Date(d.basic.date).toLocaleDateString("en-GB", { timeZone: "Asia/Kolkata", day: "numeric", month: "short" })}` });
  const back = <BackLink href="/owner/finance/transactions">Transactions</BackLink>;
  if (error) return <Page>{back}{error.status === 404 ? <EmptyState title="Entry not found" description="It doesn't exist, was deleted, or belongs to the other books." /> : <ErrorState description={error.message} onRetry={refresh} />}</Page>;
  if (isLoading) return <Page>{back}<Skeleton className="mb-4 h-24" /><Skeleton className="h-96" /></Page>;
  const b = d.basic, p = d.party;
  const tabs = [{ value: "", label: "Details" }, { value: "history", label: `History (${d.editors.length + 1})` }, ...(d.documents.length ? [{ value: "documents", label: `Documents (${d.documents.length})` }] : [])];
  return (
    <Page>
      {back}
      <header className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-semibold tracking-tight text-gray-900">{r.costType === "Revenue" ? "+" : "−"}{formatMoney(d.money.amount)}</h1>
            <DocStatus status={d.approval.status} />{d.settlement.isSettlement && <Badge tone="blue">Settlement</Badge>}{d.reversal.isReversed && <Badge tone="red">Reversed</Badge>}{d.reversal.of && <Badge tone="purple">Reversal</Badge>}{d.method.loanAccount && <LoanBadge />}
          </div>
          <p className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-sm text-gray-600"><span>{formatDate(b.date)}</span><span>{b.category || b.costType}</span><span>{b.procedure || b.head}{b.subType ? ` · ${b.subType}` : ""}</span><span>{b.branch}</span>{r.party && <span>{r.party}</span>}</p>
        </div>
        <div className="flex flex-col items-end gap-2"><Updated meta={meta} onRefresh={refresh} busy={refreshing} /><AdminLink href={adminTxnHref(id)} /></div>
      </header>
      {d.lockReason && <p className="mb-4 flex items-center gap-2 rounded-lg bg-amber-50 px-3 py-2 text-[13px] text-amber-800"><Lock className="h-4 w-4" aria-hidden />{d.lockReason}</p>}
      <OwnerTabs label="Section" tabs={tabs} value={tabs.some((t) => t.value === tab) ? tab : ""} onChange={setTab} className="mb-4" />
      <div className="grid items-start gap-4 lg:grid-cols-3">
        <div className="min-w-0 space-y-4 lg:col-span-2">
          {tab === "history" ? <Panel title="Who entered and changed it"><History d={d} /></Panel>
            : tab === "documents" ? <Panel title="Documents"><Documents items={d.documents} /></Panel> : (
            <>
              <Panel title="Entry">
                <Facts items={[["Date", formatDate(b.date)], ["Entered at", formatDateTime(b.createdAt)], ["Category", b.category], ["In / out", b.costType === "Revenue" ? "Money in" : "Money out"], ["Procedure", b.procedure], ["Payment type", b.paymentType],
                  ["Expense head", b.head], ["Expense type", b.subType], ["Branch", b.branch], ["Payment id", b.paymentId], ["Batch", b.batchId], ["Quantity", b.quantity], ["Per session", money(b.perSessionCost)], ["Per unit", money(b.perUnitCost)], ["Remarks", b.remarks]]} />
              </Panel>
              <Panel title="Money and account">
                <Facts items={[["Amount", formatMoney(d.money.amount)], ["Discount", money(d.money.discount)], ["Method", d.method.method.replace(/_/g, " ")], ["Receipt mode", d.method.receiptMode], ["Account", d.method.account ? <Ref key="a" href={accountHref(d.method.account)}>{d.method.account}</Ref> : "No account"]]} />
              </Panel>
              <Panel title={r.costType === "Revenue" ? "Patient" : "Paid to"}>
                <Facts items={[
                  ["Patient", p.patient ? <Ref key="p" href={patientHref(p.patient.id)}>{p.patient.name || "Patient"}</Ref> : p.patientName], ["Phone", p.patient?.phone || p.patientPhone],
                  ["Payee", p.payee ? `${p.payee.name}${p.payee.kind ? ` (${p.payee.kind.toLowerCase()})` : ""}` : ""], ["Vendor", p.vendor ? <Ref key="v" href={vendorHref(p.vendor.id)}>{p.vendor.name}</Ref> : ""],
                  ["Commission to", p.commissionReceiver ? `${p.commissionReceiver.name}${p.commissionReceiver.kind ? ` (${p.commissionReceiver.kind.toLowerCase()})` : ""}` : ""], ["Stock item", p.stock?.name],
                ]} />
              </Panel>
              {d.tax && <Panel title="GST / TDS"><Facts items={[["Base amount", money(d.tax.baseAmount)], ["GST rate", d.tax.gstRate ? `${d.tax.gstRate}%` : ""], ["GST", money(d.tax.gstAmount)], ["Invoice total", money(d.tax.invoiceTotal)], ["TDS", d.tax.tdsApplied ? `${money(d.tax.tdsAmount)} at ${d.tax.tdsRate}%` : ""], ["TDS category", d.tax.tdsCategory]]} /></Panel>}
              {d.external && <Panel title="External party"><Facts items={[["Money", d.external.direction === "RECEIVED_BY" ? "Received by" : "Paid by"], ["Party", d.external.name], ["Kind", d.external.kind], ["Their method", d.external.method]]} /></Panel>}
              {d.collab && <Panel title="Collab"><Facts items={[["Our share", money(d.collab.split?.ourShare)], ["Clinic share", money(d.collab.split?.clinicShare)], ["We received", money(d.collab.split?.ourReceived)], ["Clinic received", money(d.collab.split?.clinicReceived)], ["Collab case", d.collab.caseId], ["Settlement", d.collab.settlementId], ["Crystallisation", yes(d.collab.crystallisation)]]} /></Panel>}
              <Panel flush title="Settlement and allocations"><Settlement s={d.settlement} /></Panel>
              {(d.reversal.of || d.reversal.by) && (
                <Panel title="Reversal">
                  <Facts items={[["Reverses", d.reversal.of ? <Ref key="o" href={txnHref(d.reversal.of.id)}>{`${formatDate(d.reversal.of.date)} · ${formatMoney(d.reversal.of.amount)}`}</Ref> : ""], ["Reversed by", d.reversal.by ? <Ref key="b" href={txnHref(d.reversal.by.id)}>{`${formatDate(d.reversal.by.date)} · ${formatMoney(d.reversal.by.amount)}`}</Ref> : ""], ["Reason", d.reversal.reason]]} />
                </Panel>
              )}
            </>
          )}
        </div>
        <aside className="space-y-4">
          <RecordAlerts id={id} />
          <button type="button" onClick={openAssistant} className={buttonClass("secondary", undefined, "w-full justify-center")}><Sparkles className="h-4 w-4" aria-hidden />Ask AI about this entry</button>
          <Panel title="Entered">
            <Facts items={[["By", d.enteredBy.name], ["Email", d.enteredBy.email], ["At", formatDateTime(d.enteredBy.at)], ["Edits", String(d.editors.length)], ["Last edit", d.editors[0] ? `${formatDateTime(d.editors[0].at)} by ${d.editors[0].name}` : ""]]} />
          </Panel>
        </aside>
      </div>
    </Page>
  );
}
