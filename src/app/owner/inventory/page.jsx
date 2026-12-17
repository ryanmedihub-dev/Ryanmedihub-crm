"use client";

import Link from "next/link";
import { useState } from "react";
import BreakdownBars from "@/components/owner/BreakdownBars";
import DownloadButton from "@/components/owner/DownloadButton";
import KpiCard, { KpiGrid } from "@/components/owner/KpiCard";
import OwnerPage from "@/components/owner/OwnerPage";
import OwnerTable from "@/components/owner/OwnerTable";
import OwnerTabs from "@/components/owner/OwnerTabs";
import { FilterSearch, FilterSelect } from "@/components/owner/TableFilters";
import Updated from "@/components/owner/Updated";
import useOwnerData from "@/components/owner/useOwnerData";
import { Badge, EmptyState, ErrorState, Modal, Panel, Skeleton, table } from "@/components/ui";
import { LOW_STOCK_UNITS } from "@/lib/owner/definitions";
import { formatCount, formatDate, formatMoney } from "@/lib/owner/format";

const STATUS_TABS = [
  { value: "", label: "All" }, { value: "low", label: "Low stock" }, { value: "out", label: "Out of stock" },
  { value: "expired", label: "Expired" }, { value: "expiring30", label: "Expiring in 30 days" }, { value: "expiring90", label: "In 90 days" },
];
const STATE = { expired: ["red", "Expired"], out: ["gray", "Out"], low: ["amber", "Low"], expiring30: ["amber", "Expiring"] };
const COLUMNS = [
  { key: "name", label: "Item", sort: true, render: (r) => <span className="font-medium text-gray-900">{r.name}</span> },
  { key: "location", label: "Location" },
  { key: "qty", label: "Qty", format: "count", sort: true, render: (r) => `${formatCount(r.qty)}${r.unit ? ` ${r.unit}` : ""}` },
  { key: "state", label: "Alert", render: (r) => (STATE[r.state] ? <Badge tone={STATE[r.state][0]}>{STATE[r.state][1]}</Badge> : "") },
  { key: "expiry", label: "Expiry", format: "date", sort: true },
  { key: "daysToExpiry", label: "Days left", format: "count", hidden: true },
  { key: "mrp", label: "MRP", format: "money" },
  { key: "cost", label: "Cost", format: "money", hidden: true },
  { key: "value", label: "Value (cost)", format: "money", sort: true },
  { key: "vendors", label: "Vendors", hidden: true },
  { key: "updatedAt", label: "Last updated", format: "date", hidden: true },
];

function Movement({ id, filters, onClose }) {
  const { data, error, isLoading, refresh } = useOwnerData(`/api/owner/inventory/movement`, filters, { stockId: id });
  const head = (cols) => <thead className={table.thead}><tr>{cols.map(([h, n]) => <th key={h} scope="col" className={n ? table.thNum : table.th}>{h}</th>)}</tr></thead>;
  return (
    <Modal title={data?.item.name || "Stock item"} description={data ? `${data.item.location || "No location"} · ${formatCount(data.item.qty)} ${data.item.unit} left · in the period chosen above` : undefined} onClose={onClose} size="lg">
      {error ? <ErrorState description={error.message} onRetry={refresh} /> : isLoading ? <Skeleton className="h-48" /> : (
        <div className="space-y-5">
          <section>
            <h3 className="mb-2 text-sm font-semibold text-gray-900">Sold ({formatCount(data.sales.length)})</h3>
            {!data.sales.length ? <EmptyState title="No sales in this period" className="py-4" /> : (
              <div className={`${table.wrap} max-h-72 overflow-y-auto`}>
                <table className={table.table}>
                  {head([["Date"], ["Patient"], ["Qty", 1], ["Amount", 1], ["Branch"]])}
                  <tbody className={table.tbody}>
                    {data.sales.map((t) => (
                      <tr key={t.id} className={table.tr}>
                        <td className={table.td}>{formatDate(t.date)}</td>
                        <td className={table.td}>{t.patientId ? <Link href={`/owner/clinic/patients/${t.patientId}`} className="hover:underline">{t.patient}</Link> : t.patient}</td>
                        <td className={table.tdNum}>{t.qty ?? "—"}</td><td className={table.tdNum}>{formatMoney(t.amount)}</td><td className={table.td}>{t.branch}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
          <section>
            <h3 className="mb-2 text-sm font-semibold text-gray-900">Changes (purchases, transfers, edits)</h3>
            {!data.history.length ? <EmptyState title="No changes recorded in this period" className="py-4" /> : (
              <ul className="space-y-2 text-[13px]">
                {data.history.map((h, i) => (
                  <li key={i} className="rounded-lg border border-gray-100 px-3 py-2">
                    <p className="text-xs text-gray-500">{formatDate(h.date)} · {h.by || "Unknown"}</p>
                    <p className="text-gray-800">{h.changes.map((c) => `${c.field}: ${c.from || "—"} → ${c.to || "—"}`).join(" · ")}</p>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}
    </Modal>
  );
}

function MedicineSales({ filters }) {
  const { data, error, isLoading, refresh } = useOwnerData("/api/owner/inventory/medicine-sales", filters, { groupBy: "medicine" });
  return (
    <Panel title="Medicine sales" description={data ? `${formatMoney(Math.round(data.total.revenue))} from ${formatCount(data.total.units)} units in the period` : "In the period chosen above"}
      actions={<DownloadButton dataset="inventory.medicineSales" filters={filters} />}>
      {error ? <ErrorState description={error.message} onRetry={refresh} /> : isLoading ? <Skeleton className="h-56" />
        : <BreakdownBars top={10} rows={data.rows.map((r) => ({ key: r.key, label: r.label, value: r.revenue, note: `${formatCount(r.units)} units${r.avgPrice ? ` · avg ${formatMoney(Math.round(r.avgPrice))}` : ""}`, muted: r.key === "none" }))} />}
    </Panel>
  );
}

function Inventory({ filters: picked, setFilters, params }) {
  const filters = { ...picked, branch: "All" }; // no branch filter here: stock has no branch, medicine sales are for all branches
  const own = { location: params.get("location") || "", status: params.get("status") || "", q: params.get("q") || "" };
  const [open, setOpen] = useState(null);
  const { data: k, meta, error, isLoading, refreshing, refresh } = useOwnerData("/api/owner/inventory/kpis", filters, { location: own.location });
  const all = useOwnerData("/api/owner/inventory/kpis", filters); // the list of locations
  const show = (status) => { setFilters({ status }); document.getElementById("stock")?.scrollIntoView({ behavior: "smooth" }); };

  return (
    <>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <FilterSelect label="Location" allLabel="All locations" value={own.location} options={(all.data?.locations || []).map((l) => ({ value: l, label: l }))} onChange={(location) => setFilters({ location })} />
        <Updated meta={meta} onRefresh={refresh} busy={refreshing} />
      </div>
      {error && <ErrorState className="mb-4" description={error.message} onRetry={refresh} />}
      <KpiGrid className="mb-4 xl:grid-cols-6">
        <KpiCard label="Items" info="Stock items now. Stock isn't split by branch or books; location is as typed on the item." value={k?.items} loading={isLoading} note={k ? `${formatCount(Math.round(k.units))} units` : undefined} />
        <KpiCard label="Stock value (cost)" info="Quantity × purchase cost. Items with no purchase cost aren't valued." format="money" value={k?.value.cost} loading={isLoading}
          note={k ? (k.value.noCost ? `${k.value.noCost} items have no cost recorded` : `${formatMoney(Math.round(k.value.mrp))} at MRP`) : undefined} />
        <KpiCard label="Low stock" info={`1 to ${LOW_STOCK_UNITS} units left.`} value={k?.low} loading={isLoading} goodWhen="down" href="#stock" />
        <KpiCard label="Out of stock" info="0 units left." value={k?.out} loading={isLoading} goodWhen="down" href="#stock" />
        <KpiCard label="Expired" info="Expiry date has passed. Items with no expiry date aren't counted." value={k?.expired} loading={isLoading} goodWhen="down" href="#stock" />
        <KpiCard label="Expiring in 30 days" value={k?.expiring30} loading={isLoading} goodWhen="down" href="#stock" />
      </KpiGrid>

      {k && (k.expired > 0 || k.expiring30 > 0) && (
        <div className="mb-4 flex flex-wrap gap-x-4 gap-y-1 rounded-lg bg-amber-50 px-4 py-2.5 text-[13px] text-amber-900">
          {k.expired > 0 && <button type="button" onClick={() => show("expired")} className="font-medium hover:underline">{formatCount(k.expired)} items expired</button>}
          {k.expiring30 > 0 && <button type="button" onClick={() => show("expiring30")} className="font-medium hover:underline">{formatCount(k.expiring30)} expire within 30 days</button>}
        </div>
      )}

      <div id="stock" className="mb-4 scroll-mt-20">
        <OwnerTabs label="Stock status" tabs={STATUS_TABS} value={own.status} onChange={(status) => setFilters({ status })} className="mb-3 max-w-full overflow-x-auto" />
        <OwnerTable id="inventory" title="Stock" description="Click an item for its sales and history" path="/api/owner/inventory/list" filters={filters}
          extra={{ location: own.location, status: own.status || "all", q: own.q }} defaultSort={{ key: "name", dir: "asc" }} columns={COLUMNS}
          download={{ dataset: "inventory.stock" }} onRow={(r) => setOpen(r.id)} summary={(d) => `${formatCount(d.total)} items`}
          controls={<FilterSearch value={own.q} onChange={(q) => setFilters({ q })} placeholder="Item name" />} />
      </div>

      <MedicineSales filters={filters} />
      {open && <Movement id={open} filters={filters} onClose={() => setOpen(null)} />}
    </>
  );
}

export default function InventoryPage() {
  return (
    <OwnerPage title="Inventory" description="Stock levels, expiry and medicine sales." filterBar={{ branch: false, compare: false }}>
      {(args) => <Inventory {...args} />}
    </OwnerPage>
  );
}
