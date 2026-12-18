"use client";

import Link from "next/link";
import { use } from "react";
import { Sparkles } from "lucide-react";
import KpiCard, { KpiGrid } from "@/components/owner/KpiCard";
import OwnerFilterBar from "@/components/owner/OwnerFilterBar";
import { useOpenAssistant, useRegisterRecord } from "@/components/owner/OwnerNav";
import TrendChart from "@/components/owner/TrendChart";
import Updated from "@/components/owner/Updated";
import RecordAlerts from "@/components/owner/alerts/RecordAlerts";
import useOwnerData, { ownerUrl } from "@/components/owner/useOwnerData";
import useOwnerFilters from "@/components/owner/useOwnerFilters";
import { BackLink, DocStatus, payableHref, txnHref } from "@/components/owner/finance/financeUi";
import { Facts } from "@/components/owner/marketing/marketingUi";
import { MiniTable, linkClass } from "@/components/owner/sales/salesUi";
import { EmptyState, ErrorState, Page, Panel, Skeleton, buttonClass } from "@/components/ui";
import { formatCount } from "@/lib/owner/format";

export default function VendorPage({ params }) {
  const { id } = use(params);
  const [filters, setFilters, { ready }] = useOwnerFilters("thisMonth");
  const { data: v, meta, error, isLoading, refreshing, refresh } = useOwnerData(ready ? `/api/owner/finance/vendors/${id}` : null, filters);
  const openAssistant = useOpenAssistant();
  useRegisterRecord(v && { type: "vendor", id, label: v.name });
  const back = <BackLink href={ownerUrl("/owner/finance/vendors", filters)}>Vendors</BackLink>;
  if (error) return <Page>{back}{error.status === 404 ? <EmptyState title="Vendor not found" /> : <ErrorState description={error.message} onRetry={refresh} />}</Page>;
  return (
    <Page>
      {back}
      <header className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div><h1 className="text-xl font-semibold tracking-tight text-gray-900">{v?.name || "Vendor"}</h1>{v?.dealsIn && <p className="mt-1 text-sm text-gray-600">Deals in {v.dealsIn}</p>}</div>
        <Updated meta={meta} onRefresh={refresh} busy={refreshing} />
      </header>
      <OwnerFilterBar filters={filters} setFilters={setFilters} compare={false} branch={false} />
      {isLoading || !v ? <Skeleton className="h-96" /> : (
        <>
          <KpiGrid className="mb-4">
            <KpiCard label="Paid in the period" format="money" value={v.paid} note={`${formatCount(v.paymentsCount)} payments`} />
            <KpiCard label="Pending now" format="money" goodWhen="down" value={v.pending} />
            <KpiCard label="Billed, all time" info="Payables raised to this vendor, not cancelled." format="money" value={v.raised} />
            <KpiCard label="Stock items supplied" value={v.stock.length} />
          </KpiGrid>
          <div className="grid items-start gap-4 lg:grid-cols-3">
            <div className="min-w-0 space-y-4 lg:col-span-2">
              <Panel title="Paid per month" description="Last 12 months"><TrendChart data={v.monthly.map((m) => ({ bucket: m.key, amount: m.amount }))} group="month" label="Paid" height={220} series={[{ key: "amount", label: "Paid" }]} /></Panel>
              <Panel flush title="Payables" description="Pending first">
                <MiniTable rows={v.payables} empty="No payables to this vendor" columns={[
                  { key: "createdAt", label: "Raised", format: "date" }, { key: "category", label: "For", render: (r) => <Link href={payableHref(r.id)} className={linkClass}>{[r.category, r.subType].filter(Boolean).join(" · ") || r.purpose}</Link> },
                  { key: "raised", label: "Amount", format: "money" }, { key: "paid", label: "Paid", format: "money" }, { key: "pending", label: "Pending", format: "money" }, { key: "dueDate", label: "Due", format: "date" }, { key: "status", label: "Status", render: (r) => <DocStatus status={r.status} /> },
                ]} />
              </Panel>
              <Panel flush title="Payments in the period" description="Latest 200">
                <MiniTable rows={v.payments} empty="No payments in this period" columns={[
                  { key: "date", label: "Date", format: "date" }, { key: "head", label: "Head", render: (r) => <Link href={txnHref(r.id)} className={linkClass}>{[r.head, r.subType].filter(Boolean).join(" · ") || "Payment"}</Link> },
                  { key: "amount", label: "Amount", format: "money" }, { key: "account", label: "Account" }, { key: "branch", label: "Branch" }, { key: "by", label: "Entered by" },
                ]} />
              </Panel>
            </div>
            <aside className="space-y-4">
              <RecordAlerts id={id} />
              <button type="button" onClick={openAssistant} className={buttonClass("secondary", undefined, "w-full justify-center")}><Sparkles className="h-4 w-4" aria-hidden />Ask AI about this vendor</button>
              <Panel title="Contact"><Facts items={[["Phone", v.contact], ["Email", v.email], ["Address", v.address], ["GST no.", v.gst]]} /></Panel>
              <Panel flush title="Stock items supplied"><MiniTable rows={v.stock} empty="No stock items list this vendor" columns={[{ key: "name", label: "Item" }, { key: "location", label: "Where" }, { key: "quantity", label: "Qty", format: "count" }]} /></Panel>
            </aside>
          </div>
        </>
      )}
    </Page>
  );
}
