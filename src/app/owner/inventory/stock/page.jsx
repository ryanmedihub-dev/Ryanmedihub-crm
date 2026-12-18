"use client";

import OwnerPage from "@/components/owner/OwnerPage";
import OwnerTable from "@/components/owner/OwnerTable";
import OwnerTabs from "@/components/owner/OwnerTabs";
import { FilterSearch, FilterSelect } from "@/components/owner/TableFilters";
import useOwnerData from "@/components/owner/useOwnerData";
import { Badge } from "@/components/ui";
import { formatCount } from "@/lib/owner/format";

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

function Stock({ filters, setFilters, params }) {
  const own = { location: params.get("location") || "", status: params.get("status") || "", q: params.get("q") || "", inStock: params.get("inStock") === "1" };
  const locations = useOwnerData("/api/owner/inventory/kpis", filters).data?.locations || [];
  return (
    <>
      <OwnerTabs label="Stock status" tabs={STATUS_TABS} value={STATUS_TABS.some((t) => t.value === own.status) ? own.status : ""} onChange={(status) => setFilters({ status })} className="mb-3 max-w-full overflow-x-auto" />
      <OwnerTable id="inventory" views title="Stock" description="Click an item for its sales and history" path="/api/owner/inventory/list" filters={filters}
        extra={{ location: own.location, status: own.status || "all", q: own.q, ...(own.inStock && { inStock: true }) }} defaultSort={{ key: "name", dir: "asc" }} columns={COLUMNS}
        download={{ dataset: "inventory.stock" }} rowHref={(r) => `/owner/inventory/stock/${r.id}`} summary={(d) => `${formatCount(d.total)} items`}
        controls={<>
          <FilterSearch value={own.q} onChange={(q) => setFilters({ q })} placeholder="Item name" />
          {own.inStock && <button type="button" onClick={() => setFilters({ inStock: "" })} className="rounded-full bg-blue-50 px-3 py-1 text-xs font-medium text-blue-700 hover:bg-blue-100">With units left ×</button>}
          <FilterSelect label="Location" allLabel="All locations" value={own.location} options={locations.map((l) => ({ value: l, label: l }))} onChange={(location) => setFilters({ location })} />
        </>} />
    </>
  );
}

export default function StockPage() {
  return <OwnerPage title="Stock" description="Every item in stock, right now." filterBar={{ period: false, branch: false, compare: false }}>{(args) => <Stock {...args} />}</OwnerPage>;
}
