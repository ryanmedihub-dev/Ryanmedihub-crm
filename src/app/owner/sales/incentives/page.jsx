"use client";

import DownloadButton from "@/components/owner/DownloadButton";
import KpiCard, { KpiGrid } from "@/components/owner/KpiCard";
import OwnerPage from "@/components/owner/OwnerPage";
import Updated from "@/components/owner/Updated";
import useOwnerData from "@/components/owner/useOwnerData";
import { AgentName, MiniTable } from "@/components/owner/sales/salesUi";
import { ErrorState, Panel, Skeleton, inputClass } from "@/components/ui";
import { todayISTKey } from "@/lib/dates";

const COLUMNS = [
  { key: "name", label: "Agent", render: (r) => <AgentName r={r} /> }, { key: "employeeId", label: "Emp ID" }, { key: "branch", label: "Branch" }, { key: "tl", label: "Team leader" },
  { key: "patients", label: "Patient incentives", format: "count" }, { key: "earned", label: "Earned on patients", format: "money" }, { key: "raised", label: "Payable raised", format: "money" }, { key: "paid", label: "Paid", format: "money" }, { key: "pending", label: "Pending", format: "money" },
];

function Incentives({ setFilters, params }) {
  const now = todayISTKey().slice(0, 7);
  const ym = /^\d{4}-(0[1-9]|1[0-2])$/.test(params.get("month") || "") ? params.get("month") : now;
  const [year, month] = ym.split("-").map(Number);
  const { data: d, meta, error, isLoading, refreshing, refresh } = useOwnerData("/api/owner/sales-dept/incentives", null, { year, month });
  const t = d?.totals;
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <input type="month" aria-label="Month" value={ym} max={now} onChange={(e) => e.target.value && setFilters({ month: e.target.value === now ? "" : e.target.value })} className={inputClass(false, "w-40")} />
        <Updated meta={meta} onRefresh={refresh} busy={refreshing} />
      </div>
      <KpiGrid className="mb-5">
        <KpiCard label="Earned on patients" info="Incentives recorded on agents' patients, dated in the month, not cancelled." format="money" value={t?.earned} loading={isLoading} />
        <KpiCard label="Payables raised" info="Incentive payables raised for this month. An incentive earned on a patient is usually raised as one of these, so don't add the two." format="money" value={t?.raised} loading={isLoading} />
        <KpiCard label="Paid" format="money" value={t?.paid} loading={isLoading} />
        <KpiCard label="Still to pay" format="money" goodWhen="down" value={t?.pending} loading={isLoading} />
      </KpiGrid>
      <Panel flush title="Per agent" description="Earned and raised overlap: the same incentive can be in both" actions={<DownloadButton dataset="salesDept.incentives" extra={{ year, month }} />}>
        {error ? <ErrorState description={error.message} onRetry={refresh} /> : isLoading ? <Skeleton className="m-4 h-64" /> : <MiniTable rows={d.rows} columns={COLUMNS} empty="No agent incentives in this month" />}
      </Panel>
    </>
  );
}

export default function IncentivesPage() {
  return <OwnerPage title="Incentives" description="Incentives earned by agents, and what has been paid." filterBar={false}>{(args) => <Incentives {...args} />}</OwnerPage>;
}
