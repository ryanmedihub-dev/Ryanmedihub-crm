"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import OwnerPage from "@/components/owner/OwnerPage";
import OwnerTable from "@/components/owner/OwnerTable";
import { FilterSelect } from "@/components/owner/TableFilters";
import { CampaignForm, PLATFORM_OPTIONS } from "@/components/owner/marketing/entry";
import { PlatformPill, StatusPill, campaignHref, figureColumns } from "@/components/owner/marketing/marketingUi";
import { Button } from "@/components/ui";
import { formatCount } from "@/lib/owner/format";

const COLUMNS = [
  { key: "name", label: "Campaign", sort: true }, { key: "platform", label: "Platform", render: (r) => <PlatformPill platform={r.platform} /> }, { key: "branch", label: "Branch" }, { key: "status", label: "Status", render: (r) => <StatusPill status={r.status} /> },
  ...figureColumns(true), { key: "lastSpend", label: "Last spend", format: "date", sort: true },
];
const STATUSES = ["Active", "Paused", "Ended"].map((s) => ({ value: s, label: s }));

function Campaigns({ filters, setFilters, params }) {
  const extra = { platform: params.get("platform") || "", status: params.get("status") || "" };
  return (
    <OwnerTable id="mkt-campaigns-v2" views title="Campaigns" description="Active campaigns, and any other with spend or leads in the period. Results follow the leads received in the period up to today."
      path="/api/owner/marketing/campaign-table" filters={filters} extra={extra} columns={COLUMNS} defaultSort={{ key: "spend", dir: "desc" }} rowHref={(r) => campaignHref(r.id)} download={{ dataset: "marketing.campaigns" }}
      emptyTitle="No campaigns here yet" summary={(d) => `${formatCount(d.total)} campaigns`}
      controls={
        <>
          <FilterSelect label="Platform" value={extra.platform} options={PLATFORM_OPTIONS} onChange={(platform) => setFilters({ platform })} />
          <FilterSelect label="Status" value={extra.status} options={STATUSES} onChange={(status) => setFilters({ status })} />
        </>
      } />
  );
}

function NewCampaign() {
  const [open, setOpen] = useState(false);
  const router = useRouter();
  return (
    <>
      <Button variant="primary" size="sm" onClick={() => setOpen(true)}>New campaign</Button>
      {open && <CampaignForm onClose={() => setOpen(false)} onSaved={(r) => router.push(campaignHref(r.id))} />}
    </>
  );
}

export default function CampaignsPage() {
  return <OwnerPage title="Campaigns" description="Every campaign and its return." actions={<NewCampaign />} filterBar={{ compare: false }}>{(args) => <Campaigns {...args} />}</OwnerPage>;
}
