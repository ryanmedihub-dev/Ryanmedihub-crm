"use client";

import OwnerPage from "@/components/owner/OwnerPage";
import OwnerTable from "@/components/owner/OwnerTable";
import { FilterSearch, FilterSelect } from "@/components/owner/TableFilters";
import useOwnerData from "@/components/owner/useOwnerData";
import { PLATFORM_OPTIONS } from "@/components/owner/marketing/entry";
import { LEAD_COLUMNS, OUTCOMES, leadHref } from "@/components/owner/marketing/marketingUi";
import { formatCount } from "@/lib/owner/format";

const KEYS = ["campaignId", "platform", "outcome", "q"];

function Leads({ filters, setFilters, params }) {
  const extra = Object.fromEntries(KEYS.map((k) => [k, params.get(k) || ""]));
  const { data: campaigns } = useOwnerData("/api/owner/marketing/campaigns", {});
  return (
    <OwnerTable id="mkt-leads-v2" views title="Campaign leads" description="Lead date in the period; what they did up to today" path="/api/owner/marketing/campaign-leads" filters={filters} extra={{ ...extra, outcome: extra.outcome || "all" }}
      columns={LEAD_COLUMNS} defaultSort={{ key: "leadDate", dir: "desc" }} rowHref={(r) => leadHref(r.id)} download={{ dataset: "marketing.campaignLeads" }} pageSize={50}
      emptyTitle="No campaign leads match" summary={(d) => `${formatCount(d.total)} leads`}
      controls={
        <>
          <FilterSearch value={extra.q} onChange={(q) => setFilters({ q })} />
          <FilterSelect label="Campaign" value={extra.campaignId} options={(campaigns || []).map((c) => ({ value: c.id, label: `${c.name} (${c.platform})` }))} onChange={(campaignId) => setFilters({ campaignId })} className="md:w-56" />
          <FilterSelect label="Platform" value={extra.platform} options={PLATFORM_OPTIONS} onChange={(platform) => setFilters({ platform })} />
          <FilterSelect label="Outcome" allLabel="All leads" value={extra.outcome} options={OUTCOMES} onChange={(outcome) => setFilters({ outcome })} />
        </>
      } />
  );
}

export default function LeadsPage() {
  return <OwnerPage title="Campaign leads" description="Leads from Meta and Google ads, and what happened to each." filterBar={{ compare: false }}>{(args) => <Leads {...args} />}</OwnerPage>;
}
