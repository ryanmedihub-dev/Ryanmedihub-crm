"use client";

import OwnerPage from "@/components/owner/OwnerPage";
import OwnerTable from "@/components/owner/OwnerTable";
import { FilterSearch } from "@/components/owner/TableFilters";
import useOwnerData from "@/components/owner/useOwnerData";
import { Skeleton } from "@/components/ui";
import { formatCount, formatMoney } from "@/lib/owner/format";

const COLUMNS = [
  { key: "name", label: "Item", render: (r) => <span className="font-medium text-gray-900">{r.name}</span> },
  { key: "location", label: "Location" },
  { key: "expiry", label: "Expiry", format: "date" },
  { key: "daysToExpiry", label: "Days left", render: (r) => (r.daysToExpiry < 0 ? <span className="text-rose-700">{formatCount(-r.daysToExpiry)} days ago</span> : formatCount(r.daysToExpiry)) },
  { key: "qty", label: "Qty", format: "count", render: (r) => `${formatCount(r.qty)}${r.unit ? ` ${r.unit}` : ""}` },
  { key: "cost", label: "Cost", format: "money", hidden: true },
  { key: "value", label: "Value (cost)", format: "money" },
  { key: "mrp", label: "MRP", format: "money", hidden: true },
];

function Expiry({ filters, setFilters, params }) {
  const own = { bucket: params.get("bucket") || "30", q: params.get("q") || "", location: params.get("location") || "" };
  const { data } = useOwnerData("/api/owner/inventory/expiry", filters, { location: own.location, pageSize: 1 });
  return (
    <>
      <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {!data ? [0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-20" />) : data.buckets.map((b) => (
          <button key={b.key} type="button" onClick={() => setFilters({ bucket: b.key })} aria-pressed={own.bucket === b.key}
            className={`rounded-xl border px-4 py-3 text-left ${own.bucket === b.key ? "border-blue-300 bg-blue-50" : "border-gray-200 bg-white hover:bg-gray-50"}`}>
            <span className={`block text-[13px] ${b.key === "expired" ? "text-rose-700" : "text-gray-600"}`}>{b.label}</span>
            <span className="mt-1 block text-lg font-semibold tabular-nums text-gray-900">{formatMoney(Math.round(b.value))}</span>
            <span className="block text-xs text-gray-500">{formatCount(b.count)} items · {formatCount(Math.round(b.units))} units{b.noCost ? ` · ${b.noCost} without cost` : ""}</span>
          </button>
        ))}
      </div>
      <OwnerTable id="inventory-expiry" title={data?.buckets.find((b) => b.key === own.bucket)?.label || "Items"} description="Soonest first. Value = what is left × purchase cost." path="/api/owner/inventory/expiry" filters={filters}
        extra={{ bucket: own.bucket, q: own.q, location: own.location }} columns={COLUMNS} rowHref={(r) => `/owner/inventory/stock/${r.id}`} summary={(d) => `${formatCount(d.total)} items`}
        download={{ dataset: "inventory.stock", extra: { status: own.bucket === "expired" ? "expired" : own.bucket === "30" ? "expiring30" : "expiring90" } }}
        controls={<FilterSearch value={own.q} onChange={(q) => setFilters({ q })} placeholder="Item name" />} />
      <p className="mt-2 text-[13px] text-gray-500">The download for 31–60 and 61–90 days lists everything expiring within 90 days.</p>
    </>
  );
}

export default function ExpiryPage() {
  return <OwnerPage title="Expiry" description="Stock that has expired or expires soon, with its value at cost." filterBar={{ period: false, branch: false, compare: false }}>{(args) => <Expiry {...args} />}</OwnerPage>;
}
