"use client";

import Link from "next/link";
import { linkClass } from "@/components/owner/sales/salesUi";
import { Badge } from "@/components/ui";
import { formatDate, formatMoney } from "@/lib/owner/format";
import { STATUS_TONE, roasText } from "./entry";

// What the Marketing pages share: links, badges, columns, the lead journey.
export const campaignHref = (id) => `/owner/marketing/campaigns/${id}`;
export const leadHref = (id) => `/owner/marketing/leads/${id}`;
export const CampaignName = ({ id, name }) => (id ? <Link href={campaignHref(id)} className={linkClass}>{name || "—"}</Link> : name || "—");
export const PlatformPill = ({ platform }) => <Badge tone={platform === "Google" ? "teal" : "blue"}>{platform}</Badge>;
export const StatusPill = ({ status }) => <Badge tone={STATUS_TONE[status]}>{status}</Badge>;
const OUTCOME_TONE = { Converted: "green", Came: "blue", "Became patient": "indigo", "Already a patient": "gray", "Earlier lead": "gray" };
export const OutcomeBadge = ({ outcome }) => <Badge tone={OUTCOME_TONE[outcome]}>{outcome}</Badge>;
export const Roas = ({ v }) => roasText(v) || "—";
export const OUTCOMES = [{ value: "patient", label: "Became patients" }, { value: "came", label: "Came" }, { value: "converted", label: "Converted" }, { value: "notPatient", label: "Not a patient yet" }, { value: "alreadyPatient", label: "Already a patient" }];

// One set of campaign figures as columns. sort: whether the route can sort them.
export const figureColumns = (sort) => [
  { key: "spend", label: "Spend", format: "money", sort }, { key: "clicks", label: "Clicks", format: "count", hidden: true }, { key: "leads", label: "Leads", format: "count", sort }, { key: "cpl", label: "Cost / lead", format: "money", sort },
  { key: "patients", label: "Patients", format: "count", sort }, { key: "came", label: "Came", format: "count", sort, hidden: true }, { key: "converted", label: "Converted", format: "count", sort }, { key: "convRate", label: "Conv. %", format: "percent", sort, hidden: true },
  { key: "revenue", label: "Earned", format: "money", sort }, { key: "roas", label: "₹ per ₹1", sort, render: (r) => <Roas v={r.roas} /> }, { key: "costPerConverted", label: "Cost / converted", format: "money", sort, hidden: true },
];

export const LEAD_COLUMNS = [
  { key: "name", label: "Name", sort: true, render: (r) => <Link href={leadHref(r.id)} className={linkClass}>{r.name || r.phone}</Link> }, { key: "phone", label: "Phone" }, { key: "city", label: "City", hidden: true },
  { key: "campaign", label: "Campaign", render: (r) => <CampaignName id={r.campaignId} name={r.campaign} /> }, { key: "platform", label: "Platform", hidden: true }, { key: "leadDate", label: "Lead date", format: "date", sort: true },
  { key: "outcome", label: "Outcome", render: (r) => <OutcomeBadge outcome={r.outcome} /> }, { key: "patientName", label: "Patient", render: (r) => (r.patientId ? <Link href={`/owner/clinic/patients/${r.patientId}`} className="hover:underline">{r.patientName || "Open"}</Link> : "—") },
  { key: "statusLabel", label: "Patient status", hidden: true }, { key: "branch", label: "Branch", hidden: true }, { key: "revenue", label: "Earned", format: "money", sort: true },
];

const DOT = { lead: "bg-orange-500", added: "bg-gray-400", visit: "bg-sky-500", counselling: "bg-violet-500", payment: "bg-emerald-500", surgery: "bg-indigo-600", followup: "bg-amber-500" };
export function Journey({ items }) {
  return (
    <ol className="relative ml-1.5 border-l border-gray-200">
      {items.map((t, i) => (
        <li key={i} className="relative pb-4 pl-5 last:pb-0">
          <span className={`absolute -left-[5px] top-1.5 h-2.5 w-2.5 rounded-full ring-4 ring-white ${DOT[t.kind] || "bg-gray-400"}`} aria-hidden />
          <p className="text-xs tabular-nums text-gray-500">{formatDate(t.date)}</p>
          <p className="text-sm font-medium text-gray-900">{t.title}</p>
          {t.detail && <p className="text-[13px] text-gray-600">{t.detail}</p>}
        </li>
      ))}
    </ol>
  );
}

// Label / value pairs; empty values are left out.
export function Facts({ items }) {
  const shown = items.filter(([, v]) => v !== null && v !== undefined && v !== "");
  return (
    <dl className="grid grid-cols-1 gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
      {shown.map(([l, v]) => <div key={l} className="min-w-0"><dt className="text-xs text-gray-500">{l}</dt><dd className="mt-0.5 break-words text-gray-900">{v}</dd></div>)}
    </dl>
  );
}
export const money = (v) => (v ? formatMoney(v) : "");
