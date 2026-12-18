"use client";

import Link from "next/link";
import KpiCard, { KpiGrid } from "@/components/owner/KpiCard";
import OwnerPage from "@/components/owner/OwnerPage";
import TrendChart from "@/components/owner/TrendChart";
import Updated from "@/components/owner/Updated";
import useOwnerData, { ownerUrl } from "@/components/owner/useOwnerData";
import { roasText } from "@/components/owner/marketing/entry";
import { CampaignName, Roas } from "@/components/owner/marketing/marketingUi";
import { MiniTable, moreClass } from "@/components/owner/sales/salesUi";
import { ErrorState, Panel, Skeleton } from "@/components/ui";
import { formatCount, formatDate, formatMoney } from "@/lib/owner/format";

const PLATFORM_ROWS = [["Spend", "spend", "money"], ["Ad payments (books)", "adPayments", "money"], ["Leads", "leads", "count"], ["Cost per lead", "cpl", "money"], ["Converted", "converted", "count"], ["Earned", "revenue", "money"], ["₹ per ₹1", "roas", "roas"]];
const show = (v, f) => (f === "roas" ? roasText(v) || "—" : v === null ? "—" : f === "money" ? formatMoney(v) : formatCount(v));

function Health({ h, go }) {
  const line = "flex items-baseline justify-between gap-3 py-1.5 text-[13px]";
  return (
    <Panel title="Is the data complete?" description="Whatever the period">
      <p className={line}><span className="text-gray-600">Last spend entered for</span><Link href={go("spend")} className={moreClass}>{h.lastSpend ? formatDate(h.lastSpend) : "Never"}</Link></p>
      <p className={line}><span className="text-gray-600">Last lead upload</span><Link href={go("uploads")} className={moreClass}>{h.lastUpload ? formatDate(h.lastUpload) : "Never"}</Link></p>
      <p className={line}><span className="text-gray-600">Active campaigns</span><span className="font-medium tabular-nums text-gray-900">{formatCount(h.active)}</span></p>
      {h.silent.length > 0 && (
        <>
          <p className="mt-2 text-xs font-medium text-amber-800">No spend or leads in the last {h.days} days</p>
          <ul className="mt-1 space-y-1 text-[13px]">{h.silent.map((c) => <li key={c.id}><CampaignName id={c.id} name={c.name} /> <span className="text-gray-500">{c.platform} · {c.branch}</span></li>)}</ul>
        </>
      )}
    </Panel>
  );
}

function Overview({ filters }) {
  const { data: d, meta, error, isLoading, refreshing, refresh } = useOwnerData("/api/owner/marketing/overview", filters);
  if (error) return <ErrorState description={error.message} onRetry={refresh} />;
  const k = d?.kpis, was = (x) => (filters.compare ? k?.previous?.[x] : undefined), go = (path) => ownerUrl(`/owner/marketing/${path}`, filters);
  return (
    <>
      <div className="mb-3 flex justify-end"><Updated meta={meta} onRefresh={refresh} busy={refreshing} /></div>
      {k && !k.spend && !k.leads && (
        <div className="mb-4 rounded-lg bg-blue-50 px-4 py-2.5 text-[13px] text-blue-900">
          No ad spend or campaign leads are entered for this period. Add <Link href="/owner/marketing/campaigns" className="font-medium underline">campaigns</Link>, then <Link href="/owner/marketing/spend" className="font-medium underline">enter daily spend</Link> and <Link href="/owner/marketing/uploads" className="font-medium underline">upload leads</Link>. Ad payments come from the books, so they show already.
        </div>
      )}
      <KpiGrid className="mb-5">
        <KpiCard label="Ad spend" info="Daily spend entered in the panel, for days in the period." format="money" value={k?.spend} previous={was("spend")} goodWhen="down" loading={isLoading} href={go("spend")} />
        <KpiCard label="Ad payments (books)" info="Expenses under the head Marketing in the books: ads, tools and agencies." format="money" value={k?.adPayments} previous={was("adPayments")} goodWhen="down" loading={isLoading} note={d && `Meta ${formatMoney(d.payments.Meta)} · Google ${formatMoney(d.payments.Google)}`} href={go("spend")} />
        <KpiCard label="Leads" info="Campaign leads with a lead date in the period." value={k?.leads} previous={was("leads")} loading={isLoading} href={go("leads")} />
        <KpiCard label="Cost per lead" info="Ad spend ÷ leads." format="money" value={k?.cpl} previous={was("cpl")} goodWhen="down" loading={isLoading} />
        <KpiCard label="Converted" info="Leads of the period whose patient booked, booked surgery or closed, up to today." value={k?.converted} previous={was("converted")} loading={isLoading} note={k?.convRate != null ? `${k.convRate}% of leads` : undefined} />
        <KpiCard label="₹ earned per ₹1" info="Payments from those patients since the lead date ÷ ad spend." format="text" value={k ? roasText(k.roas) || "—" : undefined} loading={isLoading} note={k && `${formatMoney(k.revenue)} earned`} />
      </KpiGrid>
      {isLoading ? <Skeleton className="h-96" /> : (
        <>
          <Panel title="Spend and leads" description={`Per ${d.group}`} className="mb-5">
            <TrendChart label="Spend and leads" group={d.group} data={d.trend.map((r) => ({ bucket: r.key, spend: r.spend, leads: r.leads }))} series={[{ key: "spend", label: "Ad spend", format: "money" }, { key: "leads", label: "Leads", type: "line", right: true, format: "count" }]} />
          </Panel>
          <div className="grid gap-4 xl:grid-cols-3">
            <Panel flush title="Campaigns by ₹ earned per ₹1" className="xl:col-span-2" actions={<Link href={go("campaigns")} className={moreClass}>All campaigns</Link>}>
              <MiniTable rows={d.campaigns} empty="No campaign has spend or leads in this period" columns={[{ key: "name", label: "Campaign", render: (r) => <CampaignName id={r.id} name={r.name} /> }, { key: "spend", label: "Spend", format: "money" }, { key: "leads", label: "Leads", format: "count" }, { key: "converted", label: "Converted", format: "count" }, { key: "roas", label: "₹ per ₹1", render: (r) => <Roas v={r.roas} /> }]} />
            </Panel>
            <Health h={d.health} go={go} />
            <Panel flush title="Meta vs Google" className="xl:col-span-2" actions={<Link href={go("platforms")} className={moreClass}>Compare</Link>}>
              <MiniTable keyOf={(r) => r.label} rows={PLATFORM_ROWS.map(([label, key, f]) => ({ label, ...Object.fromEntries(d.platforms.map((p) => [p.platform, show(p[key], f)])) }))} columns={[{ key: "label", label: "" }, { key: "Meta", label: "Meta" }, { key: "Google", label: "Google" }]} />
            </Panel>
          </div>
        </>
      )}
    </>
  );
}

export default function MarketingPage() {
  return <OwnerPage title="Marketing" description="Ad spend, campaign leads and what they became.">{({ filters }) => <Overview filters={filters} />}</OwnerPage>;
}
