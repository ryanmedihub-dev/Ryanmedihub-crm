"use client";

import Link from "next/link";
import KpiCard, { KpiGrid } from "@/components/owner/KpiCard";
import OwnerPage from "@/components/owner/OwnerPage";
import TrendChart from "@/components/owner/TrendChart";
import Updated from "@/components/owner/Updated";
import useOwnerData, { ownerUrl } from "@/components/owner/useOwnerData";
import { CounsellorName, PatientName, Phone } from "@/components/owner/clinic/clinicUi";
import { BRANCH_NOTE, MiniTable, moreClass } from "@/components/owner/sales/salesUi";
import { ErrorState, Panel, Skeleton } from "@/components/ui";
import { formatCount, formatDate } from "@/lib/owner/format";

const count = (key, label) => ({ key, label, format: "count" });

function Overview({ filters }) {
  const { data: d, meta, error, isLoading, refreshing, refresh } = useOwnerData("/api/owner/clinic/overview", filters);
  if (error) return <ErrorState description={error.message} onRetry={refresh} />;
  const f = d?.funnel, was = (k) => (filters.compare ? f?.previous?.[k] : undefined), go = (path, extra) => ownerUrl(`/owner/clinic/${path}`, filters, extra);
  return (
    <>
      <div className="mb-3 flex items-center justify-between gap-3 text-xs text-gray-500"><span>{BRANCH_NOTE}.</span><Updated meta={meta} onRefresh={refresh} busy={refreshing} /></div>
      <KpiGrid className="mb-5">
        <KpiCard definitionId="appointments" value={f?.appointments} previous={was("appointments")} loading={isLoading} href={go("appointments", { view: "list" })} target={{ filters, metric: "appointments" }} />
        <KpiCard definitionId="consulted" value={f?.consulted} previous={was("consulted")} loading={isLoading} href={go("consultations")} />
        <KpiCard definitionId="converted" value={f?.converted} previous={was("converted")} loading={isLoading} href={go("counsellors")} target={{ filters, metric: "converted" }} />
        <KpiCard definitionId="conversionRate" format="percent" value={f?.convertedRate} previous={was("convertedRate")} loading={isLoading} />
        <KpiCard label="Follow-ups due" info="As of now: patients who came 3–60 days ago and have paid nothing." value={d?.followUps.count} loading={isLoading} href={go("follow-ups", { reason: "notConverted" })} note="now" />
        <KpiCard definitionId="pendingDues" format="money" value={d?.dues.amount} loading={isLoading} href={go("dues")} note={d && `${formatCount(d.dues.count)} patients · now`} />
      </KpiGrid>
      {isLoading ? <Skeleton className="h-96" /> : (
        <>
          <Panel title="Appointments, came and converted per day" description="By visit date" className="mb-5">
            <TrendChart label="Appointments, came and converted per day" format="count" data={d.trend.map((r) => ({ bucket: r.key, appointments: r.appointments, consulted: r.consulted, converted: r.converted }))}
              series={[{ key: "appointments", label: "Appointments", color: "#cbd5e1" }, { key: "consulted", label: "Came", color: "#93c5fd" }, { key: "converted", label: "Converted", color: "#2563eb" }]} />
          </Panel>
          <div className="grid gap-4 xl:grid-cols-3">
            <Panel flush title="Today's board" description={formatDate(d.today.date)} actions={<Link href={go("appointments")} className={moreClass}>Open the board</Link>}>
              <MiniTable rows={d.today.columns.filter((c) => c.booked)} empty="No appointments today" columns={[{ key: "label", label: "Branch" }, count("booked", "Booked"), count("came", "Came"), count("waiting", "Waiting")]} />
            </Panel>
            <Panel flush title="Top counsellors" description="By patients converted in the period" actions={<Link href={go("counsellors")} className={moreClass}>All counsellors</Link>}>
              <MiniTable rows={d.counsellors} columns={[{ key: "name", label: "Counsellor", render: (r) => <CounsellorName r={r} /> }, count("counselled", "Counselled"), count("converted", "Converted"), { key: "conversionRate", label: "Conversion", format: "percent" }]} />
            </Panel>
            <Panel flush title="Follow-ups" description="Came, paid nothing: longest wait first" actions={<Link href={go("follow-ups")} className={moreClass}>All follow-ups</Link>}>
              <MiniTable rows={d.followUps.rows} empty="Nobody to call back" columns={[{ key: "name", label: "Patient", render: (r) => <PatientName r={r} /> }, count("days", "Days"), { key: "phone", label: "Phone", render: (r) => <Phone r={r} /> }, { key: "branch", label: "Branch" }]} />
            </Panel>
          </div>
        </>
      )}
    </>
  );
}

export default function ClinicPage() {
  return <OwnerPage title="Clinic & Counselling" description="Who came, who converted, and who to call back.">{({ filters }) => <Overview filters={filters} />}</OwnerPage>;
}
