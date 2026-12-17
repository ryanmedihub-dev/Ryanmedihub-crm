"use client";

import Link from "next/link";
import KpiCard, { KpiGrid } from "@/components/owner/KpiCard";
import OwnerPage from "@/components/owner/OwnerPage";
import TrendChart from "@/components/owner/TrendChart";
import Updated from "@/components/owner/Updated";
import useOwnerData, { ownerUrl } from "@/components/owner/useOwnerData";
import { PatientName } from "@/components/owner/clinic/clinicUi";
import { BRANCH_NOTE, MiniTable, moreClass } from "@/components/owner/sales/salesUi";
import { Balance, MemberName, NoDoctor } from "@/components/owner/surgery/surgeryUi";
import { ErrorState, Panel, Skeleton } from "@/components/ui";
import { formatCount, formatDate } from "@/lib/owner/format";

const patient = { key: "name", label: "Patient", render: (r) => <PatientName r={r} /> };
const OT = [patient, { key: "place", label: "Location", render: (r) => `${r.place}${r.ot === null ? "" : ` · OT ${r.ot}`}` }, { key: "doctor", label: "Doctor", render: (r) => r.doctor || <NoDoctor /> }, { key: "pending", label: "Payment", render: (r) => <Balance r={r} /> }];

function Overview({ filters }) {
  const { data: d, meta, error, isLoading, refreshing, refresh } = useOwnerData("/api/owner/surgery-dept/overview", filters);
  if (error) return <ErrorState description={error.message} onRetry={refresh} />;
  const k = d?.kpis, was = (x) => (filters.compare ? k?.previous?.[x] : undefined), go = (path, extra) => ownerUrl(`/owner/surgery/${path}`, filters, extra);
  return (
    <>
      <div className="mb-3 flex items-center justify-between gap-3 text-xs text-gray-500"><span>{BRANCH_NOTE}.</span><Updated meta={meta} onRefresh={refresh} busy={refreshing} /></div>
      <KpiGrid className="mb-5">
        <KpiCard definitionId="surgeries" label="Surgeries done" value={k?.surgeries} previous={was("surgeries")} loading={isLoading} href={go("done")} target={{ filters, metric: "surgeries" }} />
        <KpiCard label="Scheduled, next 7 days" info="Surgeries dated tomorrow to 7 days from now, whatever the period. Only dates entered in the CRM." value={d?.next7} loading={isLoading} href={go("schedule")} note="from tomorrow" />
        <KpiCard definitionId="waitingSurgery" value={k?.waiting} loading={isLoading} href={go("waiting")} note="now" />
        <KpiCard label="Grafts implanted" value={k?.grafts} previous={was("grafts")} loading={isLoading} note={k && `recorded on ${formatCount(k.withGrafts)} of ${formatCount(k.surgeries)}`} />
        <KpiCard label="Average grafts" info="Per surgery with grafts recorded." value={k?.avgGrafts} previous={was("avgGrafts") ?? undefined} loading={isLoading} />
        <KpiCard label="PRP and GFC sessions" info="Paid sessions, and sessions on a patient with no payment found." value={k?.prpSessions} previous={was("prpSessions")} loading={isLoading} href={go("aftercare")} note={k && `${formatCount(k.prpPaid)} paid`} />
      </KpiGrid>
      {isLoading ? <Skeleton className="h-96" /> : (
        <>
          <Panel title="Surgeries per day" description="By surgery date, with grafts implanted" className="mb-5">
            <TrendChart label="Surgeries per day" format="count" data={d.trend.map((r) => ({ bucket: r.key, surgeries: r.surgeries, grafts: r.grafts }))} series={[{ key: "surgeries", label: "Surgeries" }, { key: "grafts", label: "Grafts", type: "line", right: true }]} />
          </Panel>
          <div className="grid gap-4 xl:grid-cols-2">
            {[["Today's OT", d.today], ["Tomorrow's OT", d.tomorrow]].map(([title, x]) => (
              <Panel key={title} flush title={title} description={formatDate(x.date)} actions={<Link href={go("schedule", { view: "day", day: x.date })} className={moreClass}>Open the day</Link>}><MiniTable rows={x.rows} columns={OT} empty="No surgery is dated for this day" /></Panel>
            ))}
            <Panel flush title="Waiting for a date" description="Longest since their last payment first" actions={<Link href={go("waiting")} className={moreClass}>All waiting</Link>}>
              <MiniTable rows={d.waiting} empty="Nobody is waiting" columns={[patient, { key: "branch", label: "Branch" }, { key: "daysSincePayment", label: "Days", format: "count" }, { key: "received", label: "Received", format: "money" }]} />
            </Panel>
            <Panel flush title="Surgical team" description="By surgeries in the period" actions={<Link href={go("team")} className={moreClass}>Whole team</Link>}>
              <MiniTable rows={d.team} columns={[{ key: "name", label: "Name", render: (r) => <MemberName r={r} /> }, { key: "role", label: "Role" }, { key: "surgeries", label: "Surgeries", format: "count" }, { key: "grafts", label: "Grafts", format: "count" }]} />
            </Panel>
          </div>
        </>
      )}
    </>
  );
}

export default function SurgeryPage() {
  return <OwnerPage title="Surgery" description="OT schedule, surgeries done and the surgical team.">{({ filters }) => <Overview filters={filters} />}</OwnerPage>;
}
