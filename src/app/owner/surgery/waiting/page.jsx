"use client";

import KpiCard from "@/components/owner/KpiCard";
import OwnerPage from "@/components/owner/OwnerPage";
import OwnerTable from "@/components/owner/OwnerTable";
import { FilterChip, FilterSearch, FilterSelect } from "@/components/owner/TableFilters";
import Updated from "@/components/owner/Updated";
import useOwnerData, { ownerUrl } from "@/components/owner/useOwnerData";
import { NAME, PHONE, STATUS } from "@/components/owner/clinic/clinicUi";
import { KindBadge } from "@/components/owner/surgery/surgeryUi";
import { ErrorState } from "@/components/ui";
import { STATUS_LABELS } from "@/lib/owner/definitions";
import { formatCount } from "@/lib/owner/format";

const KEYS = ["kind", "bucket", "status", "counsellorId", "olderThan", "q"];
const COLUMNS = [
  NAME, { key: "daysSincePayment", label: "Days since payment", format: "count", sort: true }, { key: "kind", label: "Note", render: (r) => <KindBadge kind={r.kind} /> }, { key: "techniqueSuggested", label: "Suggested", render: (r) => r.techniqueSuggested || "—" },
  { key: "package", label: "Package", format: "money", sort: true }, { key: "received", label: "Received", format: "money", sort: true }, { key: "pending", label: "Pending", format: "money", sort: true }, { key: "branch", label: "Branch", sort: true }, PHONE,
  { key: "counsellor", label: "Counsellor" }, { key: "agent", label: "Agent" }, { ...STATUS, hidden: true }, { key: "sessions", label: "PRP / GFC sessions", format: "count", hidden: true }, { key: "lastPaymentDate", label: "Last payment", format: "date", hidden: true },
];
const KINDS = [{ value: "surgery", label: "Waiting, no other record" }, { value: "operated", label: "Likely operated (has aftercare records)" }, { value: "sessions", label: "PRP / GFC only" }];
const LOADING = Array.from({ length: 5 }, (_, i) => ({ key: `wait${i}`, label: "Loading" }));

function Waiting({ filters, setFilters, params }) {
  const extra = Object.fromEntries(KEYS.map((k) => [k, params.get(k) || ""]));
  const F = { branch: filters.branch };
  const { data: d, meta, error, isLoading, refreshing, refresh } = useOwnerData("/api/owner/surgery-dept/waiting", F, { pageSize: 1 });
  const show = (kind) => setFilters({ kind, bucket: "" });
  const link = "font-medium underline underline-offset-2 hover:no-underline";
  return (
    <>
      <div className="mb-3 flex items-center justify-between gap-3 text-xs text-gray-500"><span>As of now. Days since their last payment.</span><Updated meta={meta} onRefresh={refresh} busy={refreshing} /></div>
      {error ? <ErrorState description={error.message} onRetry={refresh} /> : (
        <>
          {d?.all > 0 && (
            <div className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-[13px] leading-5 text-amber-900">
              Many of these may already be operated, but their surgery date wasn&apos;t entered in the CRM. <button type="button" onClick={() => show("operated")} className={link}>{formatCount(d.kinds.operated)} have aftercare or OT records</button>, so they were probably operated.
              {" "}Another <button type="button" onClick={() => show("sessions")} className={link}>{formatCount(d.kinds.sessions)} were only suggested PRP, GFC or mesotherapy</button>, which needs no surgery. That leaves <button type="button" onClick={() => show("surgery")} className={link}>{formatCount(d.kinds.surgery)} with nothing to explain it</button>.
            </div>
          )}
          <div className="mb-5 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3 2xl:grid-cols-6">
            <KpiCard definitionId="waitingSurgery" value={d?.all} loading={isLoading} href={ownerUrl("/owner/surgery/waiting", F)} />
            {(d?.buckets || LOADING).map((b) => <KpiCard key={b.key} label={b.label} info={b.key === "none" ? "No payment is recorded in the active books." : "Days since their last payment."} value={b.count} loading={isLoading} href={d && ownerUrl("/owner/surgery/waiting", F, { bucket: b.key })} />)}
          </div>
        </>
      )}
      <OwnerTable id="surgery-waiting" views title="Paid, no surgery date" path="/api/owner/surgery-dept/waiting" filters={F} extra={extra} columns={COLUMNS} defaultSort={{ key: "daysSincePayment", dir: "desc" }} download={{ dataset: "surgery.waiting" }} emptyTitle="Nobody matches these filters" pageSize={50}
        summary={(x) => `${formatCount(x.total)} patients`}
        controls={
          <>
            <FilterSearch value={extra.q} onChange={(q) => setFilters({ q })} />
            <FilterSelect label="Note" value={extra.kind} options={KINDS} onChange={(kind) => setFilters({ kind })} className="md:w-72" />
            <FilterSelect label="Waiting" value={extra.bucket} options={(d?.buckets || []).map((b) => ({ value: b.key, label: b.label }))} onChange={(bucket) => setFilters({ bucket })} />
            <FilterSelect label="Status" value={extra.status} options={["BOOKING_DONE", "SURGERY_BOOKED"].map((value) => ({ value, label: STATUS_LABELS[value] }))} onChange={(status) => setFilters({ status })} />
            <FilterSelect label="Counsellor" value={extra.counsellorId} options={[{ value: "none", label: "No counsellor recorded" }, ...(d?.counsellors || [])]} onChange={(counsellorId) => setFilters({ counsellorId })} />
            {extra.olderThan && <FilterChip onClear={() => setFilters({ olderThan: "" })}>Last payment over {extra.olderThan} days ago</FilterChip>}
          </>
        } />
    </>
  );
}

export default function WaitingPage() {
  return <OwnerPage title="Waiting for date" description="Patients who paid for surgery and have no surgery date." filterBar={{ period: false, compare: false }}>{(args) => <Waiting {...args} />}</OwnerPage>;
}
