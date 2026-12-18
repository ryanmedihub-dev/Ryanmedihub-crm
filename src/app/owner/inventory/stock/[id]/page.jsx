"use client";

import Link from "next/link";
import { use } from "react";
import { Sparkles } from "lucide-react";
import KpiCard, { KpiGrid } from "@/components/owner/KpiCard";
import { useOpenAssistant, useRegisterRecord } from "@/components/owner/OwnerNav";
import TrendChart from "@/components/owner/TrendChart";
import Updated from "@/components/owner/Updated";
import RecordAlerts from "@/components/owner/alerts/RecordAlerts";
import useOwnerData from "@/components/owner/useOwnerData";
import { BackLink, LogList, vendorHref } from "@/components/owner/finance/financeUi";
import { Facts } from "@/components/owner/marketing/marketingUi";
import { MiniTable, linkClass } from "@/components/owner/sales/salesUi";
import { Badge, EmptyState, ErrorState, Page, Panel, Skeleton, buttonClass } from "@/components/ui";
import { formatCount, formatDate, formatMoney } from "@/lib/owner/format";

const STATE = { expired: ["red", "Expired"], out: ["gray", "Out of stock"], low: ["amber", "Low stock"], expiring30: ["amber", "Expiring in 30 days"] };

export default function StockItemPage({ params }) {
  const { id } = use(params);
  const { data: s, meta, error, isLoading, refreshing, refresh } = useOwnerData(`/api/owner/inventory/stock/${id}`, {});
  const openAssistant = useOpenAssistant();
  useRegisterRecord(s && { type: "stock", id, label: s.name });
  const back = <BackLink href="/owner/inventory/stock">Stock</BackLink>;
  if (error) return <Page>{back}{error.status === 404 ? <EmptyState title="Stock item not found" /> : <ErrorState description={error.message} onRetry={refresh} />}</Page>;
  if (isLoading || !s) return <Page>{back}<Skeleton className="mb-4 h-24" /><Skeleton className="h-96" /></Page>;
  return (
    <Page>
      {back}
      <header className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="flex flex-wrap items-center gap-2 text-xl font-semibold tracking-tight text-gray-900">{s.name}{STATE[s.state] && <Badge tone={STATE[s.state][0]}>{STATE[s.state][1]}</Badge>}</h1>
          <p className="mt-1 text-sm text-gray-600">{s.location || "No location"}</p>
        </div>
        <Updated meta={meta} onRefresh={refresh} busy={refreshing} />
      </header>
      <KpiGrid className="mb-4">
        <KpiCard label="In stock" value={s.qty} note={s.unit || undefined} />
        <KpiCard label="Value (cost)" info="Quantity × purchase cost." format="money" value={s.value ?? undefined} note={s.value === null ? "No purchase cost recorded" : `${formatMoney(Math.round(s.valueMrp))} at MRP`} />
        <KpiCard label="Expiry" format="text" value={s.expiry ? formatDate(s.expiry) : "Not recorded"} note={s.daysToExpiry === null ? undefined : s.daysToExpiry < 0 ? `${formatCount(-s.daysToExpiry)} days ago` : `in ${formatCount(s.daysToExpiry)} days`} />
        <KpiCard label="Sold, all time" format="money" value={s.sold.revenue} note={`${formatCount(s.sold.units)} units · ${formatCount(s.sold.sales)} sales`} />
      </KpiGrid>
      <div className="grid items-start gap-4 lg:grid-cols-3">
        <div className="min-w-0 space-y-4 lg:col-span-2">
          <Panel title="Sold per month" description="Last 12 months, in the active books"><TrendChart data={s.monthly} group="month" height={220} series={[{ key: "revenue", label: "Sold" }]} /></Panel>
          <Panel flush title="Latest sales" description="Last 100">
            <MiniTable rows={s.sales} empty="Never sold" columns={[
              { key: "date", label: "Date", format: "date" }, { key: "patient", label: "Patient", render: (r) => (r.patientId ? <Link href={`/owner/clinic/patients/${r.patientId}`} className={linkClass}>{r.patient}</Link> : r.patient) },
              { key: "qty", label: "Qty", format: "count" }, { key: "price", label: "Price", format: "money" }, { key: "amount", label: "Amount", format: "money" }, { key: "branch", label: "Branch" },
            ]} />
          </Panel>
          <Panel title="Changes" description="Edits recorded on the item (purchases and transfers show here as quantity or location changes; no separate audits are kept)">
            <LogList items={s.history.flatMap((h) => h.changes.map((c) => ({ action: c.field, from: String(c.from), to: String(c.to), by: h.by, at: h.date })))} empty="No changes recorded" />
          </Panel>
        </div>
        <aside className="space-y-4">
          <RecordAlerts id={id} />
          <button type="button" onClick={openAssistant} className={buttonClass("secondary", undefined, "w-full justify-center")}><Sparkles className="h-4 w-4" aria-hidden />Ask AI about this item</button>
          <Panel title="Facts">
            <Facts items={[["MRP", s.mrp === null ? "—" : formatMoney(s.mrp)], ["Purchase cost", s.cost === null ? "Not recorded" : formatMoney(s.cost)], ["Sold at", s.soldAt === null ? "—" : formatMoney(s.soldAt)], ["Unit", s.unit], ["Weight", s.weight], ["GST no.", s.gstNo],
              ["First sale", s.sold.first ? formatDate(s.sold.first) : "—"], ["Last sale", s.sold.last ? formatDate(s.sold.last) : "—"], ["Added by", s.createdBy ? `${s.createdBy}${s.createdAt ? `, ${formatDate(s.createdAt)}` : ""}` : "—"], ["Last updated", s.updatedAt ? formatDate(s.updatedAt) : "—"]]} />
          </Panel>
          <Panel title="Vendors">
            {s.vendors.length ? <ul className="space-y-1.5 text-[13px]">{s.vendors.map((v) => <li key={v.id}><Link href={vendorHref(v.id)} className={linkClass}>{v.name}</Link>{v.contact && <span className="ml-2 text-gray-500">{v.contact}</span>}</li>)}</ul> : <p className="text-[13px] text-gray-500">No vendor recorded</p>}
          </Panel>
        </aside>
      </div>
    </Page>
  );
}
