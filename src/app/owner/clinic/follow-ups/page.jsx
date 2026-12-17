"use client";

import OwnerPage from "@/components/owner/OwnerPage";
import OwnerTable from "@/components/owner/OwnerTable";
import { FilterSearch, FilterSelect } from "@/components/owner/TableFilters";
import { NAME, PHONE } from "@/components/owner/clinic/clinicUi";
import useOwnerData from "@/components/owner/useOwnerData";
import { Badge, Input } from "@/components/ui";
import { compactMoney, formatCount, formatMoney } from "@/lib/owner/format";

const REASONS = [{ value: "notConverted", label: "Consulted, not converted" }, { value: "booking", label: "Booking not completed" }];
const AGES = [["0-7", "Up to 7 days"], ["8-14", "8–14 days"], ["15-30", "15–30 days"], ["31-60", "31–60 days"], ["61-9999", "Over 60 days"]].map(([value, label]) => ({ value, label }));
const KEYS = ["reason", "counsellorId", "age", "q", "minDays", "maxDays", "payDays"];
const COLUMNS = [
  NAME, { key: "reason", label: "Reason", render: (r) => <Badge tone={r.reason === "booking" ? "amber" : "blue"}>{r.reasonLabel}</Badge> },
  { key: "days", label: "Waiting", sort: true, render: (r) => (r.days === null ? "No payment on record" : `${formatCount(r.days)} days since ${r.reason === "booking" ? "last payment" : "visit"}`) },
  PHONE, { key: "branch", label: "Branch", sort: true }, { key: "package", label: "Package", format: "money", sort: true }, { key: "pending", label: "Pending", format: "money", sort: true }, { key: "counsellor", label: "Counsellor" }, { key: "agent", label: "Agent" },
];

function Days({ label, usual, value, onChange }) {
  const save = (e) => e.target.validity.valid && e.target.value !== value && onChange(e.target.value);
  return <Input type="number" min="0" max="730" inputMode="numeric" aria-label={label} placeholder={String(usual)} defaultValue={value} key={value} onBlur={save} onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()} className="w-16" />;
}

function FollowUps({ filters, setFilters, params }) {
  const extra = Object.fromEntries(KEYS.map((k) => [k, params.get(k) || ""]));
  const { data: all } = useOwnerData("/api/owner/clinic/follow-ups", { branch: filters.branch }, { pageSize: 1 }); // the counsellor choices
  const day = (key, label, usual) => <Days label={label} usual={usual} value={extra[key]} onChange={(v) => setFilters({ [key]: v })} />;
  return (
    <OwnerTable id="clinic-follow-ups" views title="Patients to call back" description="As of now. Consulted patients first, then bookings; the longest wait first in each." path="/api/owner/clinic/follow-ups" filters={{ branch: filters.branch }} extra={extra} columns={COLUMNS} pageSize={50}
      download={{ dataset: "clinic.followUps" }} emptyTitle="Nobody to call back with these filters"
      summary={(d) => [`${formatCount(d.total)} patients in this list`, extra.reason !== "booking" && `${formatCount(d.counts.notConverted)} consulted, not converted`, extra.reason !== "notConverted" && `${formatCount(d.counts.booking)} bookings not completed, ${compactMoney(d.pending) || formatMoney(d.pending)} pending`].filter(Boolean).join(" · ")}
      controls={
        <>
          <FilterSearch value={extra.q} onChange={(q) => setFilters({ q })} />
          <FilterSelect label="Reason" value={extra.reason} options={REASONS} onChange={(reason) => setFilters({ reason })} className="md:w-56" />
          <FilterSelect label="Counsellor" value={extra.counsellorId} options={[{ value: "none", label: "No counsellor recorded" }, ...(all?.counsellors || [])]} onChange={(counsellorId) => setFilters({ counsellorId })} />
          <FilterSelect label="Waiting" value={extra.age} options={AGES} onChange={(age) => setFilters({ age })} />
          <span className="col-span-2 flex flex-wrap items-center gap-x-2 gap-y-2 text-[13px] text-gray-600">
            {extra.reason !== "booking" && <>Came {day("minDays", "Came at least this many days ago", 3)} to {day("maxDays", "Came at most this many days ago", 60)} days ago.</>}
            {extra.reason !== "notConverted" && <>Last payment over {day("payDays", "Last payment more than this many days ago", 30)} days ago.</>}
          </span>
        </>
      } />
  );
}

export default function FollowUpsPage() {
  return <OwnerPage title="Follow-ups" description="Patients to call back, as of now." filterBar={{ period: false, compare: false }}>{(args) => <FollowUps {...args} />}</OwnerPage>;
}
