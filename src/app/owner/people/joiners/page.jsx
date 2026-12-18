"use client";

import KpiCard, { KpiGrid } from "@/components/owner/KpiCard";
import OwnerPage from "@/components/owner/OwnerPage";
import OwnerTable from "@/components/owner/OwnerTable";
import OwnerTabs from "@/components/owner/OwnerTabs";
import TrendChart from "@/components/owner/TrendChart";
import useOwnerData from "@/components/owner/useOwnerData";
import { Badge, Panel, Skeleton } from "@/components/ui";
import { DEFINITIONS } from "@/lib/owner/definitions";
import { formatCount } from "@/lib/owner/format";

const TABS = [{ value: "", label: "Joiners" }, { value: "exits", label: "Exits" }];
const name = (r) => <span className="font-medium text-gray-900">{r.name}</span>;
const JOINERS = [
  { key: "doj", label: "Joined", format: "date" }, { key: "name", label: "Name", render: name }, { key: "role", label: "Role" }, { key: "branch", label: "Branch" },
  { key: "baseSalary", label: "Base salary", format: "money" },
  { key: "docsComplete", label: "Documents", render: (r) => (r.docsComplete ? <Badge tone="green">Complete</Badge> : <Badge tone="amber">Incomplete</Badge>) },
  { key: "offerLetterIssuedAt", label: "Offer letter", format: "date" },
  { key: "active", label: "Still here", render: (r) => (r.active ? "Yes" : <span className="text-gray-500">Left</span>) },
  { key: "code", label: "Employee ID", hidden: true },
];
const EXITS = [
  { key: "lastChanged", label: "Marked inactive (about)", format: "date" }, { key: "name", label: "Name", render: name }, { key: "role", label: "Role" }, { key: "group", label: "Group", hidden: true },
  { key: "branch", label: "Branch" }, { key: "doj", label: "Joined", format: "date" }, { key: "baseSalary", label: "Base salary", format: "money" }, { key: "code", label: "Employee ID", hidden: true },
];
const staff = (r) => `/owner/people/staff/${r.id}`;

function Joiners({ filters, setFilters, params }) {
  const tab = params.get("tab") === "exits" ? "exits" : "";
  const ex = useOwnerData("/api/owner/hr/exits", filters, { pageSize: 1 });
  const k = useOwnerData("/api/owner/hr/kpis", filters).data;
  return (
    <>
      <KpiGrid className="mb-4">
        <KpiCard label="Joined" info={DEFINITIONS.joined.short} value={k?.joined} previous={k?.previous.joined} loading={!k} />
        <KpiCard label="Left" info="Inactive staff whose record last changed in the period: there is no exit date, so this is an approximation." value={k?.exits} previous={k?.previous.exits} goodWhen="down" loading={!k} />
        <KpiCard label="Net change" value={k ? k.joined - k.exits : undefined} loading={!k} />
      </KpiGrid>
      <Panel className="mb-4" title="Joined and left per month" description="12 months up to the end of the period">
        {!ex.data ? <Skeleton className="h-56" /> : <TrendChart data={ex.data.trend} group="month" height={220} series={[{ key: "joined", label: "Joined" }, { key: "left", label: "Left (approx.)" }]} />}
      </Panel>
      <OwnerTabs label="List" tabs={TABS} value={tab} onChange={(t) => setFilters({ tab: t })} className="mb-3" />
      {tab === "exits" ? (
        <OwnerTable id="hr-exits" title="Exits" description="Inactive staff whose record last changed in the period" path="/api/owner/hr/exits" filters={filters} columns={EXITS} rowHref={staff} summary={(d) => `${formatCount(d.total)} left`} />
      ) : (
        <OwnerTable id="hr-joiners" title="Joiners" description="Date of joining in the period" path="/api/owner/hr/joiners" filters={filters} columns={JOINERS} download={{ dataset: "hr.joiners" }} rowHref={staff} summary={(d) => `${formatCount(d.total)} joined`} />
      )}
    </>
  );
}

export default function JoinersPage() {
  return <OwnerPage title="Joiners & exits" description="Who joined and who left." filterBar={{ compare: false }}>{(args) => <Joiners {...args} />}</OwnerPage>;
}
