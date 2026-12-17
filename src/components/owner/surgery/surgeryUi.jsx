"use client";

import Link from "next/link";
import { Contact, PatientName, patientHref } from "@/components/owner/clinic/clinicUi";
import { linkClass } from "@/components/owner/sales/salesUi";
import { Badge, Modal, buttonClass } from "@/components/ui";
import { formatCount, formatDate, formatMoney } from "@/lib/owner/format";

// What the Surgery pages share: names, badges, columns and one surgery's dialog.
export const memberHref = (id) => `/owner/surgery/team/${id}`;
export const MemberName = ({ r }) => (r.placeholder ? <span className="text-gray-500">{r.name}</span> : <><Link href={memberHref(r.id)} className={linkClass}>{r.name}</Link>{!r.active && <Badge className="ml-1.5">Left</Badge>}</>);

export const STATES = { scheduled: ["Scheduled", "blue"], today: ["Today", "indigo"], done: ["Done", "green"] };
export const StateBadge = ({ state }) => <Badge tone={STATES[state][1]}>{STATES[state][0]}</Badge>;
export const KINDS = { surgery: ["Waiting", "gray"], operated: ["Likely operated", "amber"], sessions: ["PRP / GFC only", "blue"] };
export const KindBadge = ({ kind }) => <Badge tone={KINDS[kind][1]}>{KINDS[kind][0]}</Badge>;
export const Balance = ({ r }) => (r.pending > 0 ? <span className="text-rose-700">Balance {formatMoney(r.pending)}</span> : "Fully paid");
export const SLOT_COLUMNS = [["doctor", "Doctor"], ["seniorTech", "Senior technician"], ["implanterRight", "Implanter (right)"], ["implanterLeft", "Implanter (left)"], ["graftingPerson", "Grafting"], ["helper", "Helper"]];
export const NoDoctor = () => <Badge tone="amber">No doctor recorded</Badge>;

export const PATIENT = { key: "name", label: "Patient", sort: true, render: (r) => <PatientName r={r} /> };
export const TEAM_COLUMNS = SLOT_COLUMNS.map(([key, label]) => (key === "doctor" ? { key, label, render: (r) => r.doctor || <NoDoctor /> } : { key, label, hidden: key !== "seniorTech", render: (r) => r[key] || "—" }));

export function SurgeryDialog({ r, onClose }) {
  const facts = [
    ["Location", r.place], ["OT", r.ot ?? "—"], ["Technique", r.technique || "—"], ["Grafts needed", r.graftsNeeded ? formatCount(r.graftsNeeded) : "—"], ["Grafts implanted", r.graftsImplanted ? formatCount(r.graftsImplanted) : "—"], ["Payment", <Balance key="b" r={r} />],
    ...SLOT_COLUMNS.map(([k, label]) => [label, r[k] || "Not recorded"]),
  ];
  return (
    <Modal size="sm" title={r.name || "Unnamed patient"} description={[r.branch, formatDate(r.date)].filter(Boolean).join(" · ")} onClose={onClose} footer={<Link href={`${patientHref(r.id)}?tab=surgery`} className={buttonClass("primary")}>Open the full file</Link>}>
      <div className="mb-4 flex flex-wrap items-center gap-3"><StateBadge state={r.state} /><Contact phone={r.phone} /></div>
      <dl className="grid grid-cols-2 gap-x-6 gap-y-3 text-sm">{facts.map(([l, v]) => <div key={l} className="min-w-0"><dt className="text-xs text-gray-500">{l}</dt><dd className="mt-0.5 break-words text-gray-900">{v}</dd></div>)}</dl>
    </Modal>
  );
}
