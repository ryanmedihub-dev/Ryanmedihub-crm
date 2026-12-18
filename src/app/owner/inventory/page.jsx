"use client";

import Link from "next/link";
import BreakdownBars from "@/components/owner/BreakdownBars";
import KpiCard, { KpiGrid } from "@/components/owner/KpiCard";
import OwnerPage from "@/components/owner/OwnerPage";
import { FilterSelect } from "@/components/owner/TableFilters";
import Updated from "@/components/owner/Updated";
import useOwnerData, { ownerUrl } from "@/components/owner/useOwnerData";
import { ErrorState, Panel, Skeleton } from "@/components/ui";
import { LOW_STOCK_UNITS } from "@/lib/owner/definitions";
import { formatCount, formatMoney } from "@/lib/owner/format";

const more = "text-sm font-medium text-blue-700 hover:underline";

function Inventory({ filters: picked, setFilters, params }) {
  const filters = { ...picked, branch: "All" }; // stock has no branch; medicine sales here are for all branches
  const location = params.get("location") || "";
  const { data: k, meta, error, isLoading, refreshing, refresh } = useOwnerData("/api/owner/inventory/overview", filters, { location });
  const stock = (status) => ownerUrl("/owner/inventory/stock", filters, { status, location });
  return (
    <>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <FilterSelect label="Location" allLabel="All locations" value={location} options={(k?.locations?.length ? k.locations : location ? [location] : []).map((l) => ({ value: l, label: l }))} onChange={(v) => setFilters({ location: v })} />
        <Updated meta={meta} onRefresh={refresh} busy={refreshing} />
      </div>
      {error && <ErrorState className="mb-4" description={error.message} onRetry={refresh} />}
      <KpiGrid className="mb-4 xl:grid-cols-6">
        <KpiCard label="Items" info="Stock items now. Stock isn't split by branch or books; location is as typed on the item." value={k?.items} loading={isLoading} note={k ? `${formatCount(Math.round(k.units))} units` : undefined} href={stock("")} />
        <KpiCard label="Stock value (cost)" info="Quantity × purchase cost. Items with no purchase cost aren't valued." format="money" value={k?.value.cost} loading={isLoading}
          note={k ? (k.value.noCost ? `${k.value.noCost} items have no cost recorded` : `${formatMoney(Math.round(k.value.mrp))} at MRP`) : undefined} />
        <KpiCard label="Low stock" info={`1 to ${LOW_STOCK_UNITS} units left.`} value={k?.low} loading={isLoading} goodWhen="down" href={stock("low")} />
        <KpiCard label="Out of stock" info="0 units left." value={k?.out} loading={isLoading} goodWhen="down" href={stock("out")} />
        <KpiCard label="Expired" info="Expiry date has passed. Items with no expiry date aren't counted." value={k?.expired} loading={isLoading} goodWhen="down" href={ownerUrl("/owner/inventory/expiry", filters, { bucket: "expired", location })} />
        <KpiCard label="Expiring in 30 days" value={k?.expiring30} loading={isLoading} goodWhen="down" href={ownerUrl("/owner/inventory/expiry", filters, { bucket: "30", location })} />
      </KpiGrid>
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Panel title="Top medicines sold" description={k ? `${formatMoney(Math.round(k.sales.revenue))} from ${formatCount(k.sales.units)} units in the period, all branches` : "In the period"}
          actions={<Link href={ownerUrl("/owner/inventory/sales", picked)} className={more}>All sales →</Link>}>
          {isLoading || !k ? <Skeleton className="h-56" /> : (
            <BreakdownBars rows={k.topMedicines.map((r) => ({ key: r.key, label: r.label, value: r.revenue, note: `${formatCount(r.units)} units`, muted: r.key === "none", href: r.key !== "none" ? `/owner/inventory/stock/${r.key}` : undefined }))} emptyText="No medicine sold in this period" />
          )}
        </Panel>
        <Panel title="Expiry" description="Stock left, value at purchase cost" actions={<Link href={ownerUrl("/owner/inventory/expiry", filters, { location })} className={more}>Expiry →</Link>}>
          {isLoading || !k ? <Skeleton className="h-40" /> : (
            <ul className="divide-y divide-gray-100">
              {k.expiry.map((b) => (
                <li key={b.key}>
                  <Link href={ownerUrl("/owner/inventory/expiry", filters, { bucket: b.key, location })} className="flex items-baseline justify-between gap-3 py-2.5 text-[13px] hover:bg-gray-50">
                    <span className={b.key === "expired" && b.count ? "font-medium text-rose-700" : "text-gray-700"}>{b.label}</span>
                    <span className="tabular-nums text-gray-900">{formatCount(b.count)} items · <span className="font-medium">{formatMoney(Math.round(b.value))}</span>{b.noCost ? <span className="text-xs text-gray-500"> ({b.noCost} without cost)</span> : null}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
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
