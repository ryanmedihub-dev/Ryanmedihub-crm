"use client";

import Link from "next/link";
import DownloadButton from "@/components/owner/DownloadButton";
import KpiCard, { KpiGrid } from "@/components/owner/KpiCard";
import OwnerPage from "@/components/owner/OwnerPage";
import OwnerTabs from "@/components/owner/OwnerTabs";
import TrendChart from "@/components/owner/TrendChart";
import useOwnerData, { ownerUrl } from "@/components/owner/useOwnerData";
import { MiniTable, linkClass } from "@/components/owner/sales/salesUi";
import { ErrorState, Panel, Skeleton } from "@/components/ui";

const TABS = [{ value: "", label: "By medicine" }, { value: "day", label: "By day" }, { value: "branch", label: "By branch" }];

function Sales({ filters, setFilters, params }) {
  const groupBy = TABS.some((t) => t.value === params.get("by")) ? params.get("by") : "";
  const { data, error, isLoading, refresh } = useOwnerData("/api/owner/inventory/medicine-sales", filters, { groupBy: groupBy || "medicine" });
  // Drill: an item opens its stock page (sales listed there); a day or branch opens the Medicine entries in Transactions.
  const txns = (extra) => ownerUrl("/owner/finance/transactions", { ...filters, ...extra }, { category: "MEDICINE" });
  const label = (r) => (groupBy === "" ? (r.key !== "none" ? <Link href={`/owner/inventory/stock/${r.key}`} className={linkClass}>{r.label}</Link> : r.label)
    : <Link href={txns(groupBy === "day" ? { preset: "custom", from: r.key, to: r.key } : { branch: r.key })} className={linkClass}>{r.label}</Link>);
  const rows = (data?.rows || []).filter((r) => groupBy !== "day" || r.sales);
  return (
    <>
      <KpiGrid className="mb-4">
        <KpiCard label="Medicine sold" info="Revenue entries of category Medicine in the period." format="money" value={data?.total.revenue} loading={isLoading} href={txns({})} />
        <KpiCard label="Units" value={data?.total.units} loading={isLoading} />
        <KpiCard label="Sales" info="Medicine entries." value={data?.total.sales} loading={isLoading} />
      </KpiGrid>
      {groupBy === "day" && data && <Panel className="mb-4" title="Per day"><TrendChart data={data.rows.map((r) => ({ bucket: r.key, revenue: r.revenue || 0 }))} group="day" height={220} series={[{ key: "revenue", label: "Medicine sold" }]} /></Panel>}
      <OwnerTabs label="Group" tabs={TABS} value={groupBy} onChange={(by) => setFilters({ by })} className="mb-3" />
      <Panel flush title={TABS.find((t) => t.value === groupBy).label} description={groupBy === "" ? "Click a medicine for its stock page and sales" : "Click for the entries in Transactions"}
        actions={<DownloadButton dataset="inventory.medicineSales" filters={filters} />}>
        {error ? <ErrorState description={error.message} onRetry={refresh} /> : isLoading ? <Skeleton className="m-4 h-56" /> : (
          <MiniTable keyOf={(r) => r.key} rows={rows} empty="No medicine sold in this period" columns={[
            { key: "label", label: groupBy === "day" ? "Day" : groupBy === "branch" ? "Branch" : "Medicine", render: label },
            ...(groupBy === "" ? [{ key: "location", label: "Location" }] : []),
            { key: "units", label: "Units", format: "count" }, { key: "sales", label: "Sales", format: "count" }, { key: "avgPrice", label: "Avg price", format: "money" }, { key: "revenue", label: "Revenue", format: "money" },
          ]} />
        )}
      </Panel>
    </>
  );
}

export default function MedicineSalesPage() {
  return <OwnerPage title="Medicine sales" description="Medicines sold to patients, by medicine, day or branch." filterBar={{ compare: false }}>{(args) => <Sales {...args} />}</OwnerPage>;
}
