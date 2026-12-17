"use client";

import Link from "next/link";
import { MessageCircle, Phone as PhoneIcon } from "lucide-react";
import StatusBadge from "@/components/owner/StatusBadge";
import { linkClass } from "@/components/owner/sales/salesUi";
import { Badge } from "@/components/ui";

// What the Clinic pages share: patient links and columns.
export const patientHref = (id) => `/owner/clinic/patients/${id}`;
export const counsellorHref = (id) => `/owner/clinic/counsellors/${id}`;
export const PatientName = ({ r }) => <Link href={patientHref(r.id)} className={linkClass}>{r.name || "—"}</Link>;
// "Other" stands for a name nobody entered, so it opens nothing.
export const CounsellorName = ({ r }) => (r.placeholder ? <span className="text-gray-500">{r.name}</span> : <><Link href={counsellorHref(r.id)} className={linkClass}>{r.name}</Link>{!r.active && <Badge className="ml-1.5">Left</Badge>}</>);
export const Phone = ({ r }) => (r.phone ? <a href={`tel:${r.phone}`} className="text-indigo-700 hover:underline">{r.phone}</a> : "—");

// Call and WhatsApp links. A 10-digit number is Indian.
export function Contact({ phone }) {
  const digits = String(phone || "").replace(/\D/g, "").replace(/^0+/, "");
  if (!digits) return null;
  const cls = "inline-flex items-center gap-1 text-sm text-indigo-700 hover:underline";
  return (
    <>
      <a href={`tel:${phone}`} className={cls}><PhoneIcon className="h-3.5 w-3.5" aria-hidden />{phone}</a>
      <a href={`https://wa.me/${digits.length === 10 ? `91${digits}` : digits}`} target="_blank" rel="noopener noreferrer" className={cls}><MessageCircle className="h-3.5 w-3.5" aria-hidden />WhatsApp</a>
    </>
  );
}

export const NAME = { key: "name", label: "Patient", sort: true, render: (r) => <PatientName r={r} /> };
export const PHONE = { key: "phone", label: "Phone", render: (r) => <Phone r={r} /> };
export const STATUS = { key: "status", label: "Status", render: (r) => <StatusBadge status={r.status} /> };
export const CONSULTATIONS = [
  NAME, { key: "visitDate", label: "Visit date", format: "date", sort: true }, { key: "branch", label: "Branch" }, { key: "counsellor", label: "Counsellor" }, { key: "agent", label: "Agent", hidden: true },
  { key: "techniqueSuggested", label: "Technique", render: (r) => r.techniqueSuggested || "—" }, { key: "graftsSuggested", label: "Grafts", format: "count", sort: true, render: (r) => r.graftsSuggested?.toLocaleString("en-IN") || "—" },
  { key: "quoted", label: "Quoted", format: "money", hidden: true }, { key: "finalPackage", label: "Final package", format: "money", sort: true }, { key: "ready", label: "Ready for surgery", render: (r) => r.ready || "—" }, STATUS,
  { key: "firstPaymentDate", label: "First payment", format: "date" }, { key: "received", label: "Received", format: "money", sort: true },
];
