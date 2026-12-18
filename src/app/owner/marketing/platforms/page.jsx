"use client";

import OwnerPage from "@/components/owner/OwnerPage";
import TrendChart from "@/components/owner/TrendChart";
import Updated from "@/components/owner/Updated";
import useOwnerData from "@/components/owner/useOwnerData";
import { roasText } from "@/components/owner/marketing/entry";
import { MiniTable } from "@/components/owner/sales/salesUi";
import { ErrorState, Panel, Skeleton } from "@/components/ui";
import { formatCount, formatMoney } from "@/lib/owner/format";

const ROWS = [["Spend", "spend", "money"], ["Ad payments (books)", "adPayments", "money"], ["Clicks", "clicks", "count"], ["Leads", "leads", "count"], ["Cost per lead", "cpl", "money"], ["Became patients", "patients", "count"], ["Converted", "converted", "count"], ["Earned", "revenue", "money"], ["₹ earned per ₹1", "roas", "roas"], ["Cost per converted", "costPerConverted", "money"]];
const show = (v, f) => (f === "roas" ? roasText(v) || "—" : v === null || v === undefined ? "—" : f === "money" ? formatMoney(v) : formatCount(v));
const COLORS = { Meta: "#2563eb", Google: "#14b8a6" };
const pair = (rows, key) => rows.map((r) => ({ bucket: r.key, Meta: r.Meta[key], Google: r.Google[key] }));
const series = (type) => ["Meta", "Google"].map((k) => ({ key: k, label: k, color: COLORS[k], type }));

function Platforms({ filters }) {
  const { data: d, meta, error, isLoading, refreshing, refresh } = useOwnerData("/api/owner/marketing/platforms", filters);
  if (error) return <ErrorState description={error.message} onRetry={refresh} />;
  if (isLoading) return <Skeleton className="h-96" />;
  const [meta_, google] = d.platforms;
  return (
    <>
      <div className="mb-3 flex justify-end"><Updated meta={meta} onRefresh={refresh} busy={refreshing} /></div>
      <Panel flush title="Side by side" description="Spend and leads in the period; results up to today" className="mb-5">
        <MiniTable keyOf={(r) => r.label} rows={ROWS.map(([label, key, f]) => ({ label, Meta: show(meta_[key], f), Google: show(google[key], f) }))} columns={[{ key: "label", label: "" }, { key: "Meta", label: "Meta" }, { key: "Google", label: "Google" }]} />
      </Panel>
      <div className="mb-5 grid gap-4 lg:grid-cols-2">
        <Panel title="Spend per month" description="Last 6 months to the end of the period"><TrendChart label="Spend per month by platform" group="month" data={pair(d.trend, "spend")} series={series("bar")} /></Panel>
        <Panel title="Leads per month" description="Last 6 months to the end of the period"><TrendChart label="Leads per month by platform" group="month" format="count" data={pair(d.trend, "leads")} series={series("line")} /></Panel>
      </div>
      <Panel flush title="By branch" description="In the period">
        <MiniTable rows={d.branches} empty="No spend or leads in this period" columns={[
          { key: "label", label: "Branch" }, ...["Meta", "Google"].flatMap((p) => [{ key: `${p}s`, label: `${p} spend`, format: "money", render: (r) => formatMoney(r[p].spend) }, { key: `${p}l`, label: `${p} leads`, format: "count", render: (r) => formatCount(r[p].leads) }, { key: `${p}r`, label: `${p} ₹ per ₹1`, render: (r) => roasText(r[p].roas) || "—" }]),
        ]} />
      </Panel>
    </>
  );
}

export default function PlatformsPage() {
  return <OwnerPage title="Meta vs Google" description="The two ad platforms compared." filterBar={{ compare: false }}>{({ filters }) => <Platforms filters={filters} />}</OwnerPage>;
}
